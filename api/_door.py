# Decides who gets to search, does the work, and sends back the answer.
# Every search costs money. The shop code always works. Without it, anyone can try
# a few for free. Each try leaves a tiny file in the site's storage, so it only counts once.
import hmac
import ipaddress
import json
import os

from _openai import Problem, make_seal

MOST_BYTES = 4_400_000
SHORTEST_CODE = 8
FREE_SEARCHES = 3
MOST_STEPS = 25  # one search asks the server several times: labels, manuals, maintenance


def claim(name):
    """Saves a tiny file with this name. False if it's already there, so nobody can use it twice."""
    from vercel.blob import sync as storage  # only the live site needs this
    try:
        storage.put_blob(name, b'1', access='private', content_type='text/plain')
        return True
    except storage.BlobError as error:
        if 'already exists' in str(error):
            return False
        print('Storage trouble:', type(error).__name__)
        raise Problem(401, 'Free searches are off right now. To search, type in the shop code.')


def give_back(name):
    """Takes the file away, so a search that broke on our end doesn't count."""
    from vercel.blob import sync as storage
    try:
        storage.delete_blob(name)
    except storage.BlobError as error:
        print('Storage trouble:', type(error).__name__)


def visitor(page):
    """The visitor's internet address, scrambled. We never keep the real one."""
    try:
        address = ipaddress.ip_address(str(page.headers.get('x-real-ip')).strip())
    except ValueError:
        raise Problem(401, 'To search, type in the shop code.')
    if address.version == 6:  # one home has a lot of these, so count them all as one
        address = ipaddress.ip_network(f'{address}/64', strict=False)
    return make_seal(f'visitor {address}')[:32]


def make_pass(who, number, step):
    """Lets the page take the next step of a free search. Each one only works for one step."""
    if step > MOST_STEPS:
        return 'none left'
    return f"{who}.{number}.{step}.{make_seal(f'pass {who} {number} {step}')}"


def start_free_search(page):
    who = visitor(page)
    for number in range(1, FREE_SEARCHES + 1):
        name = f'tries/{who}/{number}/start'
        if claim(name):
            return {'pass': make_pass(who, number, 1), 'left': FREE_SEARCHES - number}, name
    raise Problem(401, f"You've used your {FREE_SEARCHES} free searches. To search more, type in the shop code.")


def carry_on(old_pass):
    who, number, step = (str(old_pass).split('.') + ['', '', ''])[:3]
    real = step.isdecimal() and hmac.compare_digest(str(old_pass).encode(), make_pass(who, number, int(step)).encode())
    # Two tries at each step, because the page asks again if the internet drops.
    if not real or not any(claim(f'tries/{who}/{number}/step{step}{turn}') for turn in 'ab'):
        raise Problem(409, 'That search ran out. Click Search again.')
    return {'pass': make_pass(who, number, int(step) + 1), 'left': FREE_SEARCHES - int(number)}, None


def let_in(page, asked):
    """Gives back what a free search needs for its next step, and the file that counts it."""
    code = os.environ.get('SHOP_CODE', '').strip()
    if not code and not os.environ.get('VERCEL'):
        return {}, None  # on the shop's own computer, nobody else can get to it
    if len(code) < SHORTEST_CODE:
        raise Problem(503, "The AI isn't set up yet.")  # missing, or too easy to guess
    typed = str(asked.get('shopCode') or '').strip()
    if not typed:
        from vercel.headers import set_headers
        set_headers(page.headers)  # how the storage knows it's really our site asking
        return carry_on(asked['pass']) if asked.get('pass') else start_free_search(page)
    if not hmac.compare_digest(typed.encode(), code.encode()):
        raise Problem(401, "That's not the shop code. Check it and click Search again.")
    return {}, None


def answer_page(page, work):
    """Reads what the page sent, does the work, and sends back the answer."""
    free, counted = {}, None
    try:
        body = page.rfile.read(int(page.headers.get('Content-Length') or 0))
        if len(body) > MOST_BYTES:
            raise Problem(413, 'Those pictures are too big all together. Take a few out and try again.')
        try:
            asked = json.loads(body)
        except ValueError:
            asked = None
        if not isinstance(asked, dict):
            raise Problem(400, "That didn't come through. Try again.")
        free, counted = let_in(page, asked)
        code, answer = 200, work(asked)
    except Problem as problem:
        code, answer = problem.code, {'error': problem.message}
        if counted:  # the very first step broke, so it shouldn't cost them a search
            give_back(counted)
            free = {}

    body = json.dumps({**answer, **free}).encode()
    page.send_response(code)
    page.send_header('Content-Type', 'application/json')
    page.send_header('Cache-Control', 'no-store')
    page.send_header('Content-Length', str(len(body)))
    page.end_headers()
    page.wfile.write(body)
