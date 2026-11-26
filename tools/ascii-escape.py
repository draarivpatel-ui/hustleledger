"""Rewrite invisible, control, separator and dash characters in source files as \\uXXXX escapes.
Visible letters (Spanish accents, for example) stay as they are. Run after editing:
    python3 -I tools/ascii-escape.py js/*.mjs tests/*.mjs"""
import sys, unicodedata
DASHES = {0x2012, 0x2013, 0x2014, 0x2015, 0x2212}
def risky(c):
    o = ord(c)
    if o < 128:
        return False
    return o in DASHES or unicodedata.category(c) in ('Cc', 'Cf', 'Zs', 'Zl', 'Zp', 'Mn', 'Co', 'Cn', 'Lo') and not c.isalpha() or unicodedata.category(c) in ('Cc', 'Cf', 'Zs', 'Zl', 'Zp', 'Mn') or o in (0x115F, 0x1160, 0x3164, 0xFFA0)
for path in sys.argv[1:]:
    s = open(path, encoding='utf-8').read()
    out = ''.join('\\u%04X' % ord(c) if risky(c) and ord(c) < 0x10000 else c for c in s)
    if out != s:
        open(path, 'w', encoding='utf-8').write(out)
        print('escaped', path)
