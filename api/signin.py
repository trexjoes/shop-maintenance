# Trades the shop code for a sign-in, so the page never has to keep the code itself.
import os
import sys
from http.server import BaseHTTPRequestHandler

sys.path.insert(0, os.path.dirname(__file__))
from _door import answer_sign_in


class handler(BaseHTTPRequestHandler):  # Vercel looks for this name
    def do_POST(self):
        answer_sign_in(self)
