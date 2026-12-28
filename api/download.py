# Downloads a manual through our server, so it saves as a file and doesn't just open.
# It only works for manuals our own search found. The seal proves that.
import hmac
import http.client
import ipaddress
import os
import socket
import ssl
import sys
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler
from urllib.parse import parse_qs, urlsplit

sys.path.insert(0, os.path.dirname(__file__))
from _openai import make_seal
from _sources import may_read
from manual import safe_link

# Vercel can only send small files. Bigger manuals open from the maker's site there.
ON_VERCEL = bool(os.environ.get('VERCEL'))
BIGGEST_MANUAL = 4_000_000 if ON_VERCEL else 80_000_000
LONGEST_FETCH = 60  # seconds to get a whole file


class Unsafe(OSError):
    """The link goes somewhere we never fetch from, like a private network."""


def find_addresses(host):
    """Where a website really is. Stops here unless every address is a public one."""
    found = socket.getaddrinfo(host, 443, proto=socket.IPPROTO_TCP)  # an OSError if there's no such website
    try:
        addresses = [place[4][0] for place in found]
        if not addresses or not all(ipaddress.ip_address(address).is_global for address in addresses):
            raise Unsafe('private address')
    except ValueError:
        raise Unsafe('odd address')
    return addresses


class CheckedConnection(http.client.HTTPSConnection):
    """Connects to the very address it just checked. A website can't pass the check with
    one address and then be reached at another."""

    def connect(self):
        address = find_addresses(self.host)[0]
        self.sock = socket.create_connection((address, self.port), self.timeout)
        self.sock = self._context.wrap_socket(self.sock, server_hostname=self.host)


class CheckedHttps(urllib.request.HTTPSHandler):
    def https_open(self, request):
        return self.do_open(CheckedConnection, request, context=ssl.create_default_context())


class CheckEveryStop(urllib.request.HTTPRedirectHandler):
    """If the website sends us somewhere else, checks that place too. Five hops at the most."""

    max_redirections = 5

    def redirect_request(self, request, response, code, message, headers, new_link):
        if not safe_link(new_link):
            raise Unsafe('unsafe link')
        return super().redirect_request(request, response, code, message, headers, new_link)


OPENER = urllib.request.build_opener(CheckedHttps, CheckEveryStop)


def get_manual(pdf, biggest=BIGGEST_MANUAL, longest=LONGEST_FETCH):
    """Gets the whole manual, and makes sure it really is a PDF. It stops as soon as the
    file turns out bigger than allowed, or takes too long, whatever the website says its size is."""
    if not safe_link(pdf):
        raise Unsafe('unsafe link')
    find_addresses(urlsplit(pdf).hostname)  # says no right away to a private address
    deadline = time.monotonic() + longest
    request = urllib.request.Request(pdf, headers={'User-Agent': 'Mozilla/5.0'})
    try:
        response = OPENER.open(request, timeout=15)
    except urllib.error.URLError as error:
        if isinstance(error.reason, Unsafe):  # a stop along the way was a private address
            raise error.reason
        raise
    with response:
        size = response.headers.get('Content-Length') or ''
        file = response.read(5)
        if file != b'%PDF-' or (size.isdecimal() and int(size) > biggest):
            raise OSError('not a PDF, or too big')
        while True:
            if time.monotonic() > deadline:
                raise OSError('too slow')
            chunk = response.read(65536)
            if not chunk:
                return file
            file += chunk
            if len(file) > biggest:
                raise OSError('too big')


class handler(BaseHTTPRequestHandler):  # Vercel looks for this name
    def do_GET(self):
        asked = parse_qs(urlsplit(self.path).query)
        pdf = safe_link(asked.get('pdf', [''])[0])
        seal = asked.get('seal', [''])[0]
        if not pdf or not hmac.compare_digest(seal.encode(), make_seal(pdf).encode()):
            self.send_error(403, 'Search for the manual again to download it')
            return
        try:
            if not may_read(pdf):
                raise OSError('link only')  # the maker's own copy is the only one we hand out
            file = get_manual(pdf)
        except Unsafe:
            self.send_error(403, "That link doesn't go to a public website")
            return
        except (OSError, ValueError, http.client.HTTPException):
            # Can't get it ourselves, so send the browser to the maker's copy.
            self.send_response(302)
            self.send_header('Location', pdf)
            self.end_headers()
            return
        self.send_response(200)
        self.send_header('Content-Type', 'application/pdf')
        self.send_header('Content-Disposition', 'attachment')
        self.send_header('Content-Length', str(len(file)))
        self.end_headers()
        self.wfile.write(file)
