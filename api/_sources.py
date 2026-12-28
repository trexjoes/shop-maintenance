# Which websites the search may read manuals from, and which it only links to.
# A website on LINK_ONLY still shows up in the results, with a link to its manual.
# But the server never reads that manual, never copies maintenance out of it, and never
# passes the file along. Every step checks here, so there is one list and one rule.
from urllib.parse import urlsplit

# Website names, like 'example.com'. That covers 'www.example.com' and the rest of it too.
# The shop's owner decides what goes on this list.
LINK_ONLY = ()


def may_read(link):
    """True if we may read the manual at this link. False if we may only link to it."""
    host = (urlsplit(str(link or '')).hostname or '').lower()
    return not any(host == name or host.endswith('.' + name) for name in LINK_ONLY)
