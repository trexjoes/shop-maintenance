# Asks OpenAI. The OpenAI key stays here on the server and never gets to the page.
import hashlib
import hmac
import json
import os
import re
import time
import urllib.error
import urllib.request

OPENAI_URL = 'https://api.openai.com/v1/responses'
MODEL = 'gpt-6.1-terra'


class Problem(Exception):
    """Something went wrong, with a message the person can use. extras go to the page too."""

    def __init__(self, code, message, **extras):
        super().__init__(message)
        self.code = code
        self.message = message
        self.extras = extras


class BadFile(Problem):
    """OpenAI couldn't open the file we sent it to."""


def time_left(deadline):
    """How many seconds are left before a question has to be done."""
    return deadline - time.monotonic()


def is_about_the_file(details):
    """True if OpenAI's "bad request" answer is about the file or link we sent, not our question."""
    error = details.get('error') if isinstance(details, dict) else None
    if not isinstance(error, dict):
        return False
    words = f"{error.get('param')} {error.get('code')} {error.get('message')}".lower()
    return any(word in words for word in ('file', 'url', 'download', 'pdf'))


def ask_openai(content, answer_shape, trouble, deadline, timeout=80, **extras):
    """Sends a question to OpenAI. Gives back the answer and OpenAI's whole reply.
    It never waits past the deadline, however long this one question is allowed."""
    key = os.environ.get('OPENAI_API_KEY', '').strip()
    if not key:
        raise Problem(503, "The AI isn't set up yet.")
    timeout = min(timeout, time_left(deadline))
    if timeout < 5:
        raise Problem(504, 'That took too long. Click Search again.')

    question = {
        'model': MODEL,
        'store': False,  # ask OpenAI not to keep what we send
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
        try:
            details = json.loads(error.read(4000))
        except ValueError:
            details = {}
        inside = details.get('error') if isinstance(details, dict) and isinstance(details.get('error'), dict) else {}
        # Only the kind of error goes in the log. The words can have what was sent in them.
        print('OpenAI said no:', error.code, tidy(inside.get('type'), 40), tidy(inside.get('code'), 40),
              tidy(error.headers.get('x-request-id'), 60))
        if error.code == 401:
            raise Problem(502, "The OpenAI key isn't working.")
        if error.code == 429:
            raise Problem(502, 'OpenAI is too busy, or the credits ran out. Try again in a minute.')
        raise (BadFile if error.code == 400 and is_about_the_file(details) else Problem)(502, trouble)
    except (OSError, ValueError, AttributeError, TypeError) as error:
        print('OpenAI trouble:', type(error).__name__)
        raise Problem(502, trouble)


def make_seal(text):
    """A code only our server can make, to prove a link or a pass really came from us.
    It uses its own secret, SIGNING_SECRET. Until that is set, it falls back on the OpenAI
    key, so the seals on cards saved before still work."""
    secret = os.environ.get('SIGNING_SECRET', '').strip()
    if not secret:
        secret = f"manual {os.environ.get('OPENAI_API_KEY', '').strip()}"
    return hmac.new(secret.encode(), text.encode(), hashlib.sha256).hexdigest()


def tidy(text, longest=200):
    """Turns anything into one clean line of text that isn't too long."""
    text = re.sub(r'\s*\(?\[[^\]]*\]\(https?:[^)]*\)\)?', '', str(text or ''))  # links the AI tucks in
    return ' '.join(text.split())[:longest]


def tidy_list(lines, most=8, longest=100):
    """The same for a list of short lines."""
    lines = lines[:most] if isinstance(lines, list) else []
    return [tidy(line, longest) for line in lines if isinstance(line, str) and tidy(line)]
