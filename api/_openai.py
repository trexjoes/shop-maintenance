# Asks OpenAI. The OpenAI key stays here on the server and never gets to the page.
import hashlib
import hmac
import json
import os
import re
import urllib.error
import urllib.request

OPENAI_URL = 'https://api.openai.com/v1/responses'
MODEL = 'gpt-6.1-terra'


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


def make_seal(text):
    """A code only our server can make, to prove a link or a pass really came from us."""
    key = os.environ.get('OPENAI_API_KEY', '').strip()
    return hmac.new(f'manual {key}'.encode(), text.encode(), hashlib.sha256).hexdigest()


def tidy(text, longest=200):
    """Turns anything into one clean line of text that isn't too long."""
    text = re.sub(r'\s*\(?\[[^\]]*\]\(https?:[^)]*\)\)?', '', str(text or ''))  # links the AI tucks in
    return ' '.join(text.split())[:longest]


def tidy_list(lines, most=8, longest=100):
    """The same for a list of short lines."""
    lines = lines[:most] if isinstance(lines, list) else []
    return [tidy(line, longest) for line in lines if isinstance(line, str) and tidy(line)]
