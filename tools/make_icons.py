#!/usr/bin/env python3
"""Render GoXLR Pro X and GoXLR Soundboard icons."""
from PIL import Image, ImageDraw, ImageFilter, ImageFont
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"


def font(size):
    return ImageFont.truetype(FONT, max(8, size))


def rounded_base(size):
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    glow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    m = max(1, size // 18)
    gd.rounded_rectangle([m, m, size - m - 1, size - m - 1], radius=size // 5, fill=(150, 40, 255, 210))
    glow = glow.filter(ImageFilter.GaussianBlur(radius=max(1, size // 14)))
    img = Image.alpha_composite(img, glow)
    cyan = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    cd = ImageDraw.Draw(cyan)
    cd.rounded_rectangle([m, m, size - m - 1, size - m - 1], radius=size // 5, outline=(46, 240, 255, 230), width=max(1, size // 42))
    img = Image.alpha_composite(img, cyan)
    d = ImageDraw.Draw(img)
    inset = m + max(1, size // 40)
    d.rounded_rectangle(
        [inset, inset, size - inset - 1, size - inset - 1],
        radius=size // 6,
        fill=(7, 5, 16, 255),
        outline=(90, 50, 180, 255),
        width=max(1, size // 64),
    )
    return img


def chrome_text(draw, xy, text, fnt):
    x, y = xy
    draw.text((x + 1, y + 1), text, font=fnt, fill=(40, 36, 60, 255))
    draw.text((x, y), text, font=fnt, fill=(236, 236, 245, 255))


def prox_icon(size):
    img = rounded_base(size)
    d = ImageDraw.Draw(img)
    go = font(int(size * 0.34))
    chrome_text(d, (int(size * 0.12), int(size * 0.28)), "GO", go)
    xfont = font(int(size * 0.40))
    # purple glow behind X
    glow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.text((int(size * 0.50), int(size * 0.22)), "X", font=xfont, fill=(220, 70, 255, 255))
    glow = glow.filter(ImageFilter.GaussianBlur(radius=max(1, size // 22)))
    img = Image.alpha_composite(img, glow)
    d = ImageDraw.Draw(img)
    d.text((int(size * 0.50), int(size * 0.22)), "X", font=xfont, fill=(232, 120, 255, 255))
    if size >= 32:
        small = font(int(size * 0.12))
        d.text((int(size * 0.28), int(size * 0.70)), "PRO X", font=small, fill=(190, 180, 230, 255))
    return img


def soundboard_icon(size):
    img = rounded_base(size)
    d = ImageDraw.Draw(img)
    # 2x2 sampler pads, distinct from the Pro X wordmark
    pad = int(size * 0.16)
    gap = int(size * 0.05)
    ox = int(size * 0.18)
    oy = int(size * 0.16)
    colors = [(46, 240, 255, 255), (210, 80, 255, 255), (210, 80, 255, 255), (46, 240, 255, 255)]
    i = 0
    for row in range(2):
        for col in range(2):
            x = ox + col * (pad + gap)
            y = oy + row * (pad + gap)
            d.rounded_rectangle([x, y, x + pad, y + pad], radius=max(2, size // 28), fill=(16, 12, 32, 255), outline=colors[i], width=max(1, size // 64))
            i += 1
    # waveform to the right of the pads
    base_x = int(size * 0.62)
    mid = int(size * 0.34)
    heights = [0.08, 0.16, 0.10, 0.20, 0.12, 0.07]
    for n, h in enumerate(heights):
        x = base_x + n * max(2, size // 28)
        hh = int(size * h)
        d.line([(x, mid - hh), (x, mid + hh)], fill=(230, 230, 245, 255), width=max(1, size // 48))
    if size >= 32:
        label = font(int(size * 0.11))
        chrome_text(d, (int(size * 0.16), int(size * 0.72)), "SOUND", label)
    return img


def save_ico(path, maker):
    sizes = [16, 24, 32, 48, 64, 128, 256]
    images = [maker(s) for s in sizes]
    images[-1].save(path, format="ICO", sizes=[(s, s) for s in sizes])
    # Pillow writes one size unless the source is large and sizes= is honored.
    # Re-open and, if needed, write a multi-image ICO explicitly.
    check = Image.open(path)
    got = check.info.get("sizes") or {check.size}
    if len(got) < 5:
        images[0].save(path, format="ICO", append_images=images[1:], sizes=[(s, s) for s in sizes])


def main():
    os.makedirs(os.path.join(ROOT, "build"), exist_ok=True)
    os.makedirs(os.path.join(ROOT, "assets", "icon"), exist_ok=True)
    os.makedirs(os.path.join(ROOT, "renderer", "skin"), exist_ok=True)
    prox256 = prox_icon(256)
    prox256.save(os.path.join(ROOT, "build", "icon.png"))
    prox256.save(os.path.join(ROOT, "assets", "icon", "icon.png"))
    prox256.save(os.path.join(ROOT, "renderer", "skin", "icon.png"))
    save_ico(os.path.join(ROOT, "build", "icon.ico"), prox_icon)
    save_ico(os.path.join(ROOT, "assets", "icon", "icon.ico"), prox_icon)
    sb512 = soundboard_icon(512)
    sb512.save(os.path.join(ROOT, "assets", "icon", "goxlr-soundboard.png"))
    save_ico(os.path.join(ROOT, "assets", "icon", "goxlr-soundboard.ico"), soundboard_icon)
    print("icons written")
    ico = Image.open(os.path.join(ROOT, "build", "icon.ico"))
    print("prox ico sizes", ico.info.get("sizes"), ico.size)
    sb = Image.open(os.path.join(ROOT, "assets", "icon", "goxlr-soundboard.ico"))
    print("soundboard ico sizes", sb.info.get("sizes"), sb.size)


if __name__ == "__main__":
    main()
