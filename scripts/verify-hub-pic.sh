#!/bin/bash
# One-shot verification of the MyHub profile picture feature (server is started by the caller)
set -e
cd /home/z/my-project
B=http://localhost:3000

echo "=== 1. Default logo (no custom pic set) ==="
curl -s --max-time 20 -o /dev/null -w "hub-icon: %{http_code} redirect->%{redirect_url}\n" "$B/api/hub-icon"
curl -s -L --max-time 20 -o /dev/null -w "hub-icon followed: %{http_code} type=%{content_type} size=%{size_download}\n" "$B/api/hub-icon"

echo "=== 2. Settings GET ==="
curl -s --max-time 10 "$B/api/settings"; echo

echo "=== 3. Page metadata (favicon + manifest links) ==="
curl -s --max-time 20 "$B/" -o /tmp/page.html
rg -o 'rel="icon" href="[^"]*"|rel="apple-touch-icon" href="[^"]*"|rel="manifest" href="[^"]*"|rel="shortcut icon" href="[^"]*"' /tmp/page.html | sort -u
echo "--- header shows img to hub-icon:"
rg -c 'src="/api/hub-icon' /tmp/page.html

echo "=== 4. PWA manifest ==="
curl -s --max-time 10 "$B/manifest.webmanifest" | head -c 400; echo

echo "=== 5. Upload a CUSTOM picture (non-square red PNG, tests sharp cover-crop) ==="
python3 - <<'EOF'
from PIL import Image, ImageDraw
img = Image.new('RGB', (300, 200), (220, 40, 40))
d = ImageDraw.Draw(img)
d.ellipse([80, 30, 220, 170], fill=(255, 210, 0))
img.save('/tmp/test-pic.png')
print('test pic created: 300x200')
EOF
curl -s --max-time 30 -X POST -F "icon=@/tmp/test-pic.png;type=image/png" "$B/api/settings"; echo

echo "=== 6. hub-icon now serves the custom pic (no redirect, 512x512 PNG) ==="
curl -s --max-time 20 -o /tmp/served-icon.bin -w "hub-icon: %{http_code} type=%{content_type} size=%{size_download}\n" "$B/api/hub-icon"
python3 - <<'EOF'
from PIL import Image
im = Image.open('/tmp/served-icon.bin')
print(f'served icon: {im.format} {im.size}, first pixel (should be RED-ish):', im.convert('RGB').getpixel((5,5)))
EOF
curl -s --max-time 10 "$B/api/settings"; echo

echo "=== 7. Page metadata now busts cache with new ?v= ==="
curl -s --max-time 20 "$B/" | rg -o 'href="/api/hub-icon\?v=[0-9]+"' | sort -u | head -3

echo "=== 8. Reset to default ==="
curl -s --max-time 10 -X DELETE "$B/api/settings"; echo
curl -s --max-time 20 -o /dev/null -w "hub-icon after reset: %{http_code} redirect->%{redirect_url}\n" "$B/api/hub-icon"
curl -s --max-time 10 "$B/api/settings"; echo

echo "=== 9. GitHub token settings still work (PUT + GET) ==="
curl -s --max-time 10 -X PUT -H 'Content-Type: application/json' -d '{"token":""}' "$B/api/settings"; echo

echo "ALL CHECKS DONE"
