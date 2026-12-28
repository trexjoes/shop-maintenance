# Decides who gets to search, does the work, and sends back the answer.
# Every search costs money, so there are limits, and they are checked before any work:
#   1. Without the shop code, each internet connection gets a few free searches.
#      One home or one shop is one connection, so the people there share them.
#   2. A search is a short string of steps. A step works once, or twice if the page had
#      to ask again, and never after the search is half an hour old.
#   3. The whole site only starts so many searches a day, shop code or not.
#   4. One question can only take so long, start to finish.
# The counting is done with tiny files in the site's storage. If the storage is down,
# free searches stop. The shop's own searches still go through.
import hashlib
import hmac
import ipaddress
import itertools
import json
import os
import secrets
import threading
import time

from _openai import Problem, make_seal

MOST_BYTES = 4_400_000
SHORTEST_CODE = 8
FREE_SEARCHES = 3
MOST_STEPS = 25  # one search asks the server several times: labels, manuals, maintenance
SEARCH_MINUTES = 30  # how long a search has to finish its steps
DAILY_SEARCHES = 100  # for the whole site. The DAILY_SEARCHES setting changes it.
MOST_WRONG_CODES = 5  # wrong shop codes from one connection in a day
SIGN_IN_HOURS = 12
LONGEST = 200  # seconds one question may take. The page waits a little longer than this.
RAN_OUT = 'That search ran out. Click Search again.'


class StorageDown(Exception):
    """The site's storage isn't answering, so nothing can be counted right now."""


def today():
    return time.strftime('%Y-%m-%d', time.gmtime())


# ---------- The tiny files that do the counting ----------
def claim(name):
    """Saves a tiny file with this name. True if we got it. False if it was already there,
    so nothing can be used twice."""
    from vercel.blob import sync as storage  # only the live site needs this
    try:
        storage.put_blob(name, b'1', access='private', content_type='text/plain')
        return True
    except storage.BlobError as error:
        # The storage answers "bad request" when the file is already there.
        already = type(error) is storage.BlobError and getattr(error, 'code', '') == 'bad_request'
        if already or 'already exists' in str(error):
            return False
        raise StorageDown(type(error).__name__)


def is_there(name):
    """True if a tiny file with this name has been saved."""
    from vercel.blob import sync as storage
    try:
        storage.head_blob(name)
        return True
    except storage.BlobNotFoundError:
        return False
    except storage.BlobError as error:
        raise StorageDown(type(error).__name__)


def count(folder, most):
    """How many tiny files are in a folder. It stops counting at most."""
    from vercel.blob import sync as storage
    try:
        return sum(1 for _ in itertools.islice(storage.query_blobs(prefix=folder, page_size=1000), most))
    except storage.BlobError as error:
        raise StorageDown(type(error).__name__)


def give_back(name):
    """Takes the file away, so a search that broke on our end doesn't count."""
    from vercel.blob import sync as storage
    try:
        storage.delete_blob(name)
    except storage.BlobError as error:
        print('Storage trouble:', type(error).__name__)


def tidy_up():
    """Clears out counting files nobody needs anymore: days gone by, old wrong codes, and
    the shop's finished searches. The free tries stay, because they never start over."""
    from vercel.blob import sync as storage
    too_old = time.time() - 2 * 86400
    try:
        old = [
            file.url
            for folder in ('days/', 'wrong/', 'shop/')
            for file in itertools.islice(storage.query_blobs(prefix=folder, page_size=1000), 1000)
            if file.uploaded_at.timestamp() < too_old
        ]
        if old:
            storage.delete_blob(old[:500])
    except Exception as error:  # tidying up is never worth stopping a search for
        print('Tidy up trouble:', type(error).__name__)


def storage_trouble(error):
    """What to tell the page when the storage is down. The shop code still works then."""
    ref = secrets.token_hex(4)
    print('Storage trouble:', ref, error)
    return Problem(503, f'Free searches are off right now. The shop code still works. (Problem {ref})', offerCode=True)


# ---------- Who is asking ----------
def visitor(page):
    """The visitor's internet address, scrambled. We never keep the real one."""
    try:
        address = ipaddress.ip_address(str(page.headers.get('x-real-ip')).strip())
    except ValueError:
        raise Problem(401, 'To search, type in the shop code.')
    if address.version == 6:  # one home has a lot of these, so count them all as one
        address = ipaddress.ip_network(f'{address}/64', strict=False)
    return make_seal(f'visitor {address}')[:32]


def get_code():
    """The shop code, or '' on the shop's own computer, where nobody else can get to it."""
    code = os.environ.get('SHOP_CODE', '').strip()
    if not code and not os.environ.get('VERCEL'):
        return ''
    if len(code) < SHORTEST_CODE:
        raise Problem(503, "The AI isn't set up yet.")  # missing, or too easy to guess
    return code


def check_code(page, typed, code):
    """Stops here unless the shop code is right. Too many wrong ones locks that connection out for the day."""
    who = visitor(page)
    last_try = f'wrong/{today()}/{who}/{MOST_WRONG_CODES}'
    try:
        locked = is_there(last_try)
    except StorageDown:
        locked = False  # can't count right now, so the wait below is all that slows a guesser
    if locked:
        raise Problem(429, 'Too many wrong shop codes from this connection today. Try again tomorrow.')
    if hmac.compare_digest(typed.encode(), code.encode()):
        return
    time.sleep(1)  # makes guessing slow
    try:
        any(claim(f'wrong/{today()}/{who}/{number}') for number in range(1, MOST_WRONG_CODES + 1))
    except StorageDown as error:
        print('Storage trouble:', error)
    raise Problem(401, "That's not the shop code. Check it and click Search again.")


def make_sign_in(code, until):
    """What the page keeps after the shop code is typed. It runs out, and it stops working
    the day the shop code is changed. The code itself is never in it."""
    return f"in.{until}.{make_seal(f'sign in {until} {code}')}"


def is_signed_in(page, asked, code):
    """True if this page has the shop's sign-in. Older copies of the page send the code itself."""
    sign_in = str(asked.get('signIn') or '')
    typed = str(asked.get('shopCode') or '').strip()
    if sign_in:
        until = (sign_in.split('.') + ['', ''])[1]
        real = until.isdecimal() and hmac.compare_digest(sign_in.encode(), make_sign_in(code, until).encode())
        if not real or int(until) < time.time():
            raise Problem(401, 'Your sign-in ran out. Type the shop code again.')
        return True
    if typed:
        check_code(page, typed, code)
        return True
    return False


# ---------- One search, step by step ----------
def make_pass(kind, who, number, step, until):
    """Lets the page take the next step of a search. Each one only works for one step,
    and none of them works after the search's time is up."""
    if step > MOST_STEPS:
        return 'none left'
    return f"{kind}.{who}.{number}.{step}.{until}.{make_seal(f'pass {kind} {who} {number} {step} {until}')}"


def daily_limit():
    setting = os.environ.get('DAILY_SEARCHES', '').strip()
    return int(setting) if setting.isdecimal() else DAILY_SEARCHES


def start_search(page, is_shop):
    """Starts a search and counts it. Gives back what the page needs for the next step,
    and the file that counts a free search, so it can be given back if the first step breaks."""
    most = daily_limit()
    if count(f'days/{today()}/', most) >= most:
        raise Problem(503, 'The site has done all the searches it can for today. Try again tomorrow.')
    if secrets.randbelow(25) == 0:  # about one search in 25 does a little housekeeping
        tidy_up()
    until = int(time.time()) + SEARCH_MINUTES * 60
    if is_shop:
        claim(f'days/{today()}/{secrets.token_hex(8)}')
        return {'pass': make_pass('shop', secrets.token_hex(8), 0, 1, until)}, None
    who = visitor(page)
    for number in range(1, FREE_SEARCHES + 1):
        name = f'tries/{who}/{number}/start'
        if claim(name):
            claim(f'days/{today()}/{secrets.token_hex(8)}')
            return {'pass': make_pass('free', who, number, 1, until), 'left': FREE_SEARCHES - number}, name
    raise Problem(401, f"This internet connection has used its {FREE_SEARCHES} free searches. To search more, type in the shop code.")


def carry_on(old_pass):
    """Checks the pass for this step and hands back the one for the next step."""
    kind, who, number, step, until = (str(old_pass).split('.') + [''] * 5)[:5]
    real = (
        kind in ('free', 'shop') and number.isdecimal() and step.isdecimal() and until.isdecimal()
        and hmac.compare_digest(str(old_pass).encode(), make_pass(kind, who, int(number), int(step), int(until)).encode())
    )
    if not real or int(until) < time.time():
        raise Problem(409, RAN_OUT)
    folder = f'shop/{who}' if kind == 'shop' else f'tries/{who}/{number}'
    try:
        # Two tries at each step, because the page asks again if the internet drops.
        got = any(claim(f'{folder}/step{step}{turn}') for turn in 'ab')
    except StorageDown:
        if kind != 'shop':
            raise
        got = True  # the shop's own search goes on when the storage is down
    if not got:
        raise Problem(409, RAN_OUT)
    free = {'pass': make_pass(kind, who, int(number), int(step) + 1, int(until))}
    if kind == 'free':
        free['left'] = FREE_SEARCHES - int(number)
    return free


def let_in(page, asked):
    """Gives back what a search needs for its next step, and the file that counts it."""
    code = get_code()
    if not code:
        return {}, None
    from vercel.headers import set_headers
    set_headers(page.headers)  # how the storage knows it's really our site asking
    try:
        if asked.get('pass'):
            return carry_on(asked['pass']), None
        is_shop = is_signed_in(page, asked, code)
    except StorageDown as error:
        raise storage_trouble(error)
    try:
        return start_search(page, is_shop)
    except StorageDown as error:
        if is_shop:
            print('Storage trouble, shop search goes on:', error)
            return {}, None
        raise storage_trouble(error)


# ---------- The same question asked twice ----------
# The page asks again when the internet drops. If the first try is still being worked on,
# or just finished, on this same server, the second try gets the first one's answer.
# So the work isn't done, and paid for, twice. Each one is forgotten after ten minutes.
ASKS = {}
ASKS_LOCK = threading.Lock()
KEEP_SECONDS = 600


def join_ask(asked, body):
    """Gives back this question's spot, and True if we're the first to ask it."""
    ask_id = asked.get('askId')
    if not isinstance(ask_id, str) or not 8 <= len(ask_id) <= 64:
        return None, True
    key = (ask_id, hashlib.sha256(body).hexdigest())
    now = time.monotonic()
    with ASKS_LOCK:
        for old in [name for name, spot in ASKS.items() if now - spot['at'] > KEEP_SECONDS]:
            del ASKS[old]
        if key in ASKS:
            return ASKS[key], False
        ASKS[key] = {'at': now, 'done': threading.Event(), 'answer': None}
        return ASKS[key], True


# ---------- Reading the question and sending the answer ----------
def read_question(page):
    """Reads what the page sent. It checks the size before it reads any of it."""
    size = page.headers.get('Content-Length') or ''
    if not size.isdecimal():
        raise Problem(411, "That didn't come through. Try again.")
    if int(size) > MOST_BYTES:
        raise Problem(413, 'Those pictures are too big all together. Take a few out and try again.')
    body = page.rfile.read(int(size))
    try:
        asked = json.loads(body)
    except ValueError:
        asked = None
    if not isinstance(asked, dict):
        raise Problem(400, "That didn't come through. Try again.")
    return asked, body


def send(page, code, answer):
    body = json.dumps(answer).encode()
    page.send_response(code)
    page.send_header('Content-Type', 'application/json')
    page.send_header('Cache-Control', 'no-store')
    page.send_header('Content-Length', str(len(body)))
    page.end_headers()
    page.wfile.write(body)


def do_work(page, asked, check, work):
    """Checks the question, counts the search, and does the work. Gives back the code and the answer."""
    free, counted = {}, None
    deadline = time.monotonic() + LONGEST
    try:
        clean = check(asked)  # is the question itself all right? That's free, so it comes first.
        free, counted = let_in(page, asked)
        return 200, {**work(clean, deadline), **free}
    except Problem as problem:
        if counted:  # the very first step broke, so it shouldn't cost them a search
            give_back(counted)
            free = {}
        return problem.code, {'error': problem.message, **problem.extras, **free}
    except Exception as error:  # something nobody planned for. Say so, and don't charge them.
        ref = secrets.token_hex(4)
        print('Unplanned trouble:', ref, type(error).__name__)
        if counted:
            give_back(counted)
        return 500, {'error': f'Something went wrong on our end. If it keeps happening, tell the shop it was problem {ref}.'}


def answer_page(page, check, work):
    """Reads what the page sent, does the work, and sends back the answer.
    check looks the question over and gives back the cleaned-up parts. work does the paid part."""
    try:
        asked, body = read_question(page)
    except Problem as problem:
        send(page, problem.code, {'error': problem.message})
        return
    spot, is_first = join_ask(asked, body)
    if not is_first:  # the same question again, so wait for the first one's answer
        spot['done'].wait(LONGEST)
        send(page, *(spot['answer'] or (504, {'error': 'That took too long. Click Search again.'})))
        return
    answer = do_work(page, asked, check, work)
    if spot:
        spot['answer'] = answer
        spot['done'].set()
    send(page, *answer)


def answer_sign_in(page):
    """Trades the shop code for a sign-in that runs out. The page keeps the sign-in, never the code."""
    try:
        asked, _ = read_question(page)
        code = get_code()
        typed = str(asked.get('shopCode') or '').strip()
        if not typed or len(typed) > 80:
            raise Problem(400, 'Type the shop code.')
        if code:
            from vercel.headers import set_headers
            set_headers(page.headers)
            check_code(page, typed, code)
        until = int(time.time()) + SIGN_IN_HOURS * 3600
        send(page, 200, {'signIn': make_sign_in(code, until)})
    except Problem as problem:
        send(page, problem.code, {'error': problem.message, **problem.extras})
