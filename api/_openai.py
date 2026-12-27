# The shared part of the server: takes a request from the page, asks OpenAI,
# and sends the answer back. The OpenAI key stays here and never gets to the page.
import hashlib
import hmac
import json
import os
import re
import urllib.error
import urllib.request

OPENAI_URL = 'https://api.openai.com/v1/responses'
MODEL = 'gpt-6.1-terra'
MOST_BYTES = 4_400_000
SHORTEST_CODE = 8


class Problem(Exception):
    """Something went wrong, with a message the person can use."""

    def __init__(self, code, message):
        super().__init__(message)
        self.code = code
        self.message = message


class BadFile(Problem):
    """OpenAI couldn't open the file we sent it to."""


def ask_openai(content, answer_shape, trouble, timeout=80, **extras):
    """Sends a question to OpenAI. Gives back the answer and OpenAI's whole reply."""
    key = os.environ.get('OPENAI_API_KEY', '').strip()
    if not key:
        raise Problem(503, "The AI isn't set up yet.")

    question = {
        'model': MODEL,
        'store': False,  # don't keep what we send
        'reasoning': {'effort': 'low'},
        'max_output_tokens': 12000,
        'input': [{'role': 'user', 'content': content}],
        'text': {'format': {'type': 'json_schema', 'name': 'answer', 'strict': True, 'schema': answer_shape}},
        **extras,
    }
    request = urllib.request.Request(
        OPENAI_URL,
        data=json.dumps(question).encode(),
        headers={'Content-Type': 'application/json', 'Authorization': f'Bearer {key}'},
    )
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            reply = json.load(response)
        text = ''.join(
            part.get('text', '')
            for item in reply.get('output', []) if item.get('type') == 'message'
            for part in item.get('content', []) if part.get('type') == 'output_text'
        )
        answer = json.loads(text)
        if not isinstance(answer, dict):
            raise ValueError
        return answer, reply
    except urllib.error.HTTPError as error:
        print('OpenAI said no:', error.code, error.read(300))
        if error.code == 401:
            raise Problem(502, "The OpenAI key isn't working.")
        if error.code == 429:
            raise Problem(502, 'OpenAI is too busy, or the credits ran out. Try again in a minute.')
        raise (BadFile if error.code == 400 else Problem)(502, trouble)
    except (OSError, ValueError, AttributeError, TypeError) as error:
        print('OpenAI trouble:', type(error).__name__)
        raise Problem(502, trouble)


def check_shop_code(typed):
    """Every search costs money, so the live site only searches for people with the shop's code."""
    code = os.environ.get('SHOP_CODE', '').strip()
    if not code and not os.environ.get('VERCEL'):
        return  # on the shop's own computer, nobody else can get to it
    if len(code) < SHORTEST_CODE:
        raise Problem(503, "The AI isn't set up yet.")  # missing, or too easy to guess
    typed = str(typed or '').strip()
    if not typed:
        raise Problem(401, 'Searching needs the shop code. Type it in, then click Search again.')
    if not hmac.compare_digest(typed.encode(), code.encode()):
        raise Problem(401, "That's not the shop code. Check it and click Search again.")


def make_seal(link):
    """A code only our server can make, to prove our own search found this link."""
    key = os.environ.get('OPENAI_API_KEY', '').strip()
    return hmac.new(f'manual {key}'.encode(), link.encode(), hashlib.sha256).hexdigest()


def tidy(text, longest=200):
    """Turns anything into one clean line of text that isn't too long."""
    text = re.sub(r'\s*\(?\[[^\]]*\]\(https?:[^)]*\)\)?', '', str(text or ''))  # links the AI tucks in
    return ' '.join(text.split())[:longest]


def tidy_list(lines, most=8, longest=100):
    """The same for a list of short lines."""
    lines = lines[:most] if isinstance(lines, list) else []
    return [tidy(line, longest) for line in lines if isinstance(line, str) and tidy(line)]


def answer_page(page, work):
    """Reads what the page sent, does the work, and sends back the answer."""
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
        check_shop_code(asked.get('shopCode'))
        code, answer = 200, work(asked)
    except Problem as problem:
        code, answer = problem.code, {'error': problem.message}

    body = json.dumps(answer).encode()
    page.send_response(code)
    page.send_header('Content-Type', 'application/json')
    page.send_header('Cache-Control', 'no-store')
    page.send_header('Content-Length', str(len(body)))
    page.end_headers()
    page.wfile.write(body)
