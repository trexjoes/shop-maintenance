# Downloads a manual through our server, so it saves as a file and doesn't just open.
# It only works for manuals our own search found. The seal proves that.
import hmac
import ipaddress
import os
import socket
import sys
import urllib.request
from http.server import BaseHTTPRequestHandler
from urllib.parse import parse_qs, urlsplit

sys.path.insert(0, os.path.dirname(__file__))
from _openai import make_seal
from manual import safe_link

# Vercel can only send small files. Bigger manuals open from the maker's site there.
ON_VERCEL = bool(os.environ.get('VERCEL'))
BIGGEST_MANUAL = 4_000_000 if ON_VERCEL else 80_000_000


def is_public(link):
    """True if the link goes to a real website, not something on a private network."""
    host = urlsplit(link).hostname
    try:
        found = socket.getaddrinfo(host, 443, proto=socket.IPPROTO_TCP)
    except (OSError, UnicodeError):
        return False
    return all(ipaddress.ip_address(place[4][0]).is_global for place in found)


class CheckEveryStop(urllib.request.HTTPRedirectHandler):
    """If the website sends us somewhere else, checks that place too."""

    def redirect_request(self, request, response, code, message, headers, new_link):
        if not safe_link(new_link) or not is_public(new_link):
            raise OSError('unsafe link')
        return super().redirect_request(request, response, code, message, headers, new_link)


def open_manual(pdf, biggest=BIGGEST_MANUAL):
    """Opens the manual and makes sure it really is a PDF."""
    if not is_public(pdf):
        raise OSError('unsafe link')
    request = urllib.request.Request(pdf, headers={'User-Agent': 'Mozilla/5.0'})
    response = urllib.request.build_opener(CheckEveryStop).open(request, timeout=30)
    start = response.read(5)
    size = response.headers.get('Content-Length')
    too_big = int(size) > biggest if size else ON_VERCEL
    if start != b'%PDF-' or too_big:
        response.close()
        raise OSError('not a PDF')
    return response, start, size


class handler(BaseHTTPRequestHandler):  # Vercel looks for this name
    def do_GET(self):
        asked = parse_qs(urlsplit(self.path).query)
        pdf = safe_link(asked.get('pdf', [''])[0])
        seal = asked.get('seal', [''])[0]
        if not pdf or not hmac.compare_digest(seal.encode(), make_seal(pdf).encode()):
            self.send_error(403, 'Search for the manual again to download it')
            return
        try:
            response, start, size = open_manual(pdf)
        except (OSError, ValueError):
            # Can't get it ourselves, so send the browser to the maker's copy.
            self.send_response(302)
            self.send_header('Location', pdf)
            self.end_headers()
            return
        with response:
            self.send_response(200)
            self.send_header('Content-Type', 'application/pdf')
            self.send_header('Content-Disposition', 'attachment')
            if size:
                self.send_header('Content-Length', size)
            self.end_headers()
            self.wfile.write(start)
            while chunk := response.read(65536):
                self.wfile.write(chunk)
