#!/usr/bin/env python3
"""Cut the Home skin, sprites, and layout from the mockup image."""
import json
import os
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "assets", "home-mockup.png")
OUT = os.path.join(ROOT, "renderer", "skin")

W, H = 1672, 941

# LED columns measured from the mockup segment cores, with one pixel of glow.
FADERS = {
    "Mic": {"cx": 417, "cap": [400, 272, 39, 56], "leds": [[387, 256, 13, 246], [439, 256, 12, 246]]},
    "Music": {"cx": 494, "cap": [477, 302, 38, 56], "leds": [[465, 256, 13, 246], [515, 256, 13, 246]]},
    "Chat": {"cx": 567, "cap": [551, 352, 38, 58], "leds": [[538, 256, 12, 246], [585, 256, 12, 246]]},
    "Game": {"cx": 639, "cap": [623, 320, 38, 56], "leds": [[610, 256, 13, 246], [657, 256, 13, 246]]},
    "System": {"cx": 712, "cap": [696, 375, 38, 58], "leds": [[683, 256, 12, 246], [732, 256, 12, 246]]},
}
TRACK_TOP = 256
TRACK_BOTTOM = 504

MUTES = {
    "Mic": [388, 514, 58, 52],
    "Music": [463, 512, 60, 52],
    "Chat": [538, 512, 60, 52],
    "Game": [612, 511, 58, 52],
    "System": [684, 512, 60, 52],
}
CHANNELS = {
    "Mic": [389, 201, 57, 46],
    "Music": [466, 201, 57, 46],
    "Chat": [540, 202, 55, 45],
    "Game": [611, 202, 56, 45],
    "System": [685, 202, 55, 45],
}
KNOBS = {
    "reverb": {"cx": 899, "cy": 231, "r": 42, "min": 0, "max": 100, "home": 42},
    "pitch": {"cx": 1020, "cy": 231, "r": 42, "min": -12, "max": 12, "home": 0},
    "echo": {"cx": 898, "cy": 339, "r": 42, "min": 0, "max": 100, "home": 28},
    "gender": {"cx": 1022, "cy": 339, "r": 42, "min": -12, "max": 12, "home": 0},
}
NAV = {
    "home": [430, 8, 140, 74],
    "mixer": [575, 8, 90, 74],
    "routing": [680, 8, 110, 74],
    "effects": [805, 8, 100, 74],
    "sampler": [915, 8, 105, 74],
    "deck": [1025, 8, 130, 74],
    "lighting": [1165, 8, 105, 74],
    "profiles": [1280, 8, 105, 74],
    "settings": [1395, 8, 110, 74],
}
PROFILES = [
    ["Default", 24, 200, 278, 48],
    ["Streaming", 24, 250, 278, 46],
    ["Gaming", 24, 298, 278, 46],
    ["Recording", 24, 346, 278, 46],
    ["Podcast", 24, 394, 278, 46],
    ["Music", 24, 442, 278, 46],
    ["Custom", 24, 490, 278, 46],
]
ROUTE_COLS = [
    ["Microphone", 244, 92],
    ["Music", 337, 87],
    ["Chat", 425, 83],
    ["Game", 509, 97],
    ["System", 607, 67],
    ["Samples", 676, 68],
]
ROUTE_ROWS = [
    ["Headphones", 749, 28],
    ["BroadcastMix", 778, 29],
    ["StreamMix2", 808, 29],
    ["LineOut", 838, 29],
    ["ChatMic", 868, 29],
]
METERS = {
    "Mic": [1226, 712, 53, 127],
    "Music": [1311, 712, 53, 127],
    "Chat": [1395, 712, 53, 127],
    "Game": [1479, 712, 54, 127],
    "System": [1565, 712, 54, 127],
}


def box(x, y, w, h):
    return [int(x), int(y), int(w), int(h)]


def crop(im, b):
    x, y, w, h = b
    return im.crop((x, y, x + w, y + h))


def save(im, name):
    path = os.path.join(OUT, name)
    im.save(path)
    return name


def led_rects():
    rects = []
    for spec in FADERS.values():
        rects.extend(spec["leds"])
    return rects


def in_led(xx, yy, rects):
    for x, y, w, h in rects:
        if x <= xx < x + w and y <= yy < y + h:
            return True
    return False


def pixel_lum(pixel):
    return (pixel[0] + pixel[1] + pixel[2]) / 3


def erase_caps(src):
    """Replace each chrome cap with empty track art, leaving the LED columns intact."""
    base = src.copy()
    px = base.load()
    src_px = src.load()
    rects = led_rects()
    boxes = []
    for spec in FADERS.values():
        x, y, w, h = spec["cap"]
        # Include the glow just under the chrome so a moved cap does not leave a purple bar.
        boxes.append((x - 3, y - 4, w + 6, h + 16))

    def inside(xx, yy):
        for x, y, w, h in boxes:
            if x <= xx < x + w and y <= yy < y + h:
                return True
        return False

    def track_sample(xx, yy):
        darkest = None
        darkest_lum = 999
        for delta in range(1, 180):
            found_dark = None
            for cand in (yy - delta, yy + delta):
                if not (TRACK_TOP <= cand < TRACK_BOTTOM):
                    continue
                if inside(xx, cand) or in_led(xx, cand, rects):
                    continue
                pixel = src_px[xx, cand]
                lum = pixel_lum(pixel)
                if lum < darkest_lum:
                    darkest = pixel
                    darkest_lum = lum
                # Prefer a dark track pixel. LED spill is brighter and purple.
                if lum <= 28 and not (pixel[2] > 36 and pixel[2] > pixel[0] + 16):
                    found_dark = pixel
                    break
            if found_dark:
                return found_dark
        return darkest

    for x, y, w, h in boxes:
        for yy in range(max(0, y), min(H, y + h)):
            for xx in range(max(0, x), min(W, x + w)):
                if in_led(xx, yy, rects):
                    continue
                sample = track_sample(xx, yy)
                if sample:
                    px[xx, yy] = sample
    # Cap erase can nick the inner edge of a column. Put the mockup's own LED pixels back.
    for x, y, w, h in rects:
        for yy in range(y, min(H, y + h)):
            for xx in range(x, min(W, x + w)):
                px[xx, yy] = src_px[xx, yy]
    return base


def cap_sprite(src, spec):
    x, y, w, h = spec["cap"]
    pad = 3
    tile = src.crop((x - pad, y - pad, x + w + pad, y + h + pad)).convert("RGBA")
    # Keep the chrome cap; drop the darkest surrounding track so the sprite can move.
    pix = tile.load()
    for yy in range(tile.height):
        for xx in range(tile.width):
            r, g, b, a = pix[xx, yy]
            lum = (r + g + b) / 3
            if lum < 28 and not (r > 40 and b > 50):
                pix[xx, yy] = (r, g, b, 0)
    return tile


KNOB_CAP_R = 20


def knob_sprite(src, spec):
    """Cut the inner knob cap, including its cyan indicator."""
    r = spec["r"]
    cx, cy = spec["cx"], spec["cy"]
    tile = src.crop((cx - r, cy - r, cx + r, cy + r)).convert("RGBA")
    pix = tile.load()
    rr = KNOB_CAP_R
    for yy in range(tile.height):
        for xx in range(tile.width):
            dx = xx - r
            dy = yy - r
            if dx * dx + dy * dy > rr * rr:
                pix[xx, yy] = (0, 0, 0, 0)
    return tile


def knob_base(src, spec):
    """Keep the tick ring and cover the original cap so the cut cap can turn."""
    r = spec["r"]
    cx, cy = spec["cx"], spec["cy"]
    tile = src.crop((cx - r, cy - r, cx + r, cy + r)).convert("RGBA")
    pix = tile.load()
    samples = []
    inner = KNOB_CAP_R + 1
    for yy in range(tile.height):
        for xx in range(tile.width):
            dx = xx - r
            dy = yy - r
            if dx * dx + dy * dy > inner * inner:
                continue
            red, green, blue, alpha = pix[xx, yy]
            if not (green > 60 and blue > 60 and green > red + 12):
                samples.append((red, green, blue))
    if samples:
        fill = tuple(sum(p[i] for p in samples) // len(samples) for i in range(3)) + (255,)
    else:
        fill = (10, 14, 24, 255)
    for yy in range(tile.height):
        for xx in range(tile.width):
            dx = xx - r
            dy = yy - r
            dist2 = dx * dx + dy * dy
            if dist2 <= inner * inner:
                pix[xx, yy] = fill
            elif dist2 > (r - 1) * (r - 1):
                pix[xx, yy] = (0, 0, 0, 0)
    return tile


def check_sprite(src):
    # Headphones / Mic check, with a little padding.
    tile = src.crop((272, 746, 308, 780)).convert("RGBA")
    pix = tile.load()
    for yy in range(tile.height):
        for xx in range(tile.width):
            r, g, b, a = pix[xx, yy]
            if r < 90 or b < 110 or g > 140:
                pix[xx, yy] = (r, g, b, 0)
            elif r > 120 and b > 140:
                pix[xx, yy] = (r, g, b, 255)
    return tile


def empty_cell(src):
    # Unchecked Headphones / Music cell.
    return src.crop((348, 748, 372, 774)).convert("RGBA")


def toggle_on(src):
    return src.crop((1076, 704, 1130, 730)).convert("RGBA")


def toggle_off(on_img):
    off = Image.new("RGBA", on_img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(off)
    w, h = on_img.size
    d.rounded_rectangle([1, 2, w - 2, h - 3], radius=h // 2, fill=(42, 38, 62, 255), outline=(90, 80, 120, 255))
    knob = h - 8
    d.ellipse([4, 4, 4 + knob, 4 + knob], fill=(210, 210, 220, 255))
    return off


def unlit_meter(src, rect):
    """Keep the meter frame and paint the interior with that meter's own unlit segments."""
    tile = crop(src, rect).convert("RGBA")
    pix = tile.load()
    inset = 4
    # Music and Game are already lit near the top. Repeat only the unlit rows above that.
    first_lit = tile.height
    for yy in range(inset, tile.height - inset):
        bright = 0
        for xx in range(6, tile.width - 6):
            r, g, b, a = pix[xx, yy]
            if max(r, g, b) >= 140 and max(r, g, b) - min(r, g, b) >= 40:
                bright += 1
        if bright > 2:
            first_lit = yy
            break
    pattern_top = 6
    pattern_bottom = min(tile.height - 6, 46, max(pattern_top + 8, first_lit - 1))
    span = max(1, pattern_bottom - pattern_top)
    for yy in range(inset, tile.height - inset):
        src_y = pattern_top + ((yy - pattern_top) % span)
        for xx in range(inset, tile.width - inset):
            pix[xx, yy] = pix[xx, src_y]
    return tile


def unlit_led(src, rect):
    tile = crop(src, rect).convert("RGBA")
    pix = tile.load()
    # Reuse the column's own dark segment pixels so an unlit meter still matches the art.
    dark_rows = []
    for yy in range(tile.height):
        lum = 0
        for xx in range(tile.width):
            r, g, b, a = pix[xx, yy]
            lum += (r + g + b) / 3
        if lum / tile.width < 28:
            dark_rows.append(yy)
    if not dark_rows:
        dark_rows = [0]
    for yy in range(tile.height):
        src_y = dark_rows[yy % len(dark_rows)]
        lum = sum(sum(pix[xx, yy][:3]) / 3 for xx in range(tile.width)) / tile.width
        if lum >= 28:
            for xx in range(tile.width):
                pix[xx, yy] = pix[xx, src_y]
    return tile


def lit_led(src, rect):
    return crop(src, rect).convert("RGBA")


def full_led(src, rect):
    """Repeat the column's own lit segment art so the lit height can follow the fader."""
    tile = crop(src, rect).convert("RGBA")
    pix = tile.load()
    lit_rows = []
    for yy in range(tile.height):
        lum = sum(sum(pix[xx, yy][:3]) / 3 for xx in range(tile.width)) / tile.width
        if lum >= 48:
            lit_rows.append(yy)
    if len(lit_rows) < 4:
        return tile
    # Use a lit band from the lower half, where the mockup segments are fully lit.
    band = [yy for yy in lit_rows if yy > tile.height * 0.45]
    if len(band) < 4:
        band = lit_rows
    top, bottom = band[0], band[-1]
    span = max(1, bottom - top)
    original = tile.copy()
    src_pix = original.load()
    for yy in range(tile.height):
        lum = sum(sum(pix[xx, yy][:3]) / 3 for xx in range(tile.width)) / tile.width
        if lum >= 48:
            continue
        src_y = top + ((yy - top) % span)
        if src_y < 0 or src_y >= tile.height:
            src_y = band[yy % len(band)]
        for xx in range(tile.width):
            pix[xx, yy] = src_pix[xx, src_y]
    return tile


def deck_toggle_on(src):
    return src.crop((1588, 148, 1634, 176)).convert("RGBA")


def deck_toggle_off(on_img):
    off = Image.new("RGBA", on_img.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(off)
    w, h = on_img.size
    draw.rounded_rectangle([1, 1, w - 2, h - 2], radius=h // 2, fill=(42, 38, 62, 255), outline=(120, 110, 150, 255))
    knob = h - 8
    draw.ellipse([4, 4, 4 + knob, 4 + knob], fill=(220, 220, 230, 255))
    return off


def label_sprite(src, box, thr=110):
    tile = crop(src, box).convert("RGBA")
    pix = tile.load()
    for yy in range(tile.height):
        for xx in range(tile.width):
            r, g, b, a = pix[xx, yy]
            lum = (r + g + b) / 3
            if lum < thr or abs(r - g) > 55:
                pix[xx, yy] = (r, g, b, 0)
    return tile


def nav_home_off(src):
    box = [446, 10, 116, 72]
    tile = crop(src, box).convert("RGBA")
    pix = tile.load()
    fill = (2, 3, 8, 255)
    for yy in range(tile.height):
        for xx in range(tile.width):
            r, g, b, a = pix[xx, yy]
            lum = (r + g + b) / 3
            label = lum > 140 and abs(r - g) < 50
            purple = (b > 40 and r > 16 and b > g + 8 and not label) or (b - g > 16 and lum < 170 and not label)
            if purple or (lum < 28 and not label):
                pix[xx, yy] = fill
    return tile, box


def nav_on_bg(src):
    """Home highlight pill with the Home label removed, cut from the mockup."""
    box = [446, 10, 116, 72]
    tile = crop(src, box).convert("RGBA")
    pix = tile.load()
    fill = (42, 8, 84, 255)
    for yy in range(tile.height):
        for xx in range(tile.width):
            r, g, b, a = pix[xx, yy]
            lum = (r + g + b) / 3
            edge = xx < 8 or yy < 8 or xx > tile.width - 9 or yy > tile.height - 9
            border = edge and b > 70 and r > 40 and b > g + 10
            if not border:
                pix[xx, yy] = fill if lum > 8 or (b > g + 6) else (r, g, b, a)
            # Outside the rounded pill, keep the crop transparent.
            if lum < 12 and not border:
                pix[xx, yy] = (0, 0, 0, 0)
    return tile


def profile_off(src):
    box = [24, 200, 278, 48]
    tile = crop(src, box).convert("RGBA")
    pix = tile.load()
    fill = (6, 9, 19, 255)
    for yy in range(tile.height):
        for xx in range(tile.width):
            r, g, b, a = pix[xx, yy]
            lum = (r + g + b) / 3
            label = lum > 150 and abs(r - g) < 40 and xx < 220
            if not label:
                pix[xx, yy] = fill
    return tile


def profile_on_bg(src):
    """Default-row highlight with the label and check removed."""
    box = [24, 200, 278, 48]
    tile = crop(src, box).convert("RGBA")
    pix = tile.load()
    fill = (62, 14, 118, 255)
    for yy in range(tile.height):
        for xx in range(tile.width):
            r, g, b, a = pix[xx, yy]
            lum = (r + g + b) / 3
            edge = xx < 4 or yy < 3 or xx > tile.width - 5 or yy > tile.height - 4
            border = edge and b > 80 and r > 40
            if not border:
                pix[xx, yy] = fill
    return tile


def profile_check(src):
    tile = src.crop((268, 212, 296, 238)).convert("RGBA")
    pix = tile.load()
    for yy in range(tile.height):
        for xx in range(tile.width):
            r, g, b, a = pix[xx, yy]
            if (r + g + b) / 3 < 150:
                pix[xx, yy] = (r, g, b, 0)
    return tile


def main():
    os.makedirs(OUT, exist_ok=True)
    src = Image.open(SRC).convert("RGB")
    if src.size != (W, H):
        raise SystemExit(f"unexpected mockup size {src.size}")

    base = erase_caps(src.copy())
    save(base, "home.png")
    # 2x Lanczos keeps the UI art aligned; a generative upscaler would move edges.
    up = base.resize((W * 2, H * 2), Image.Resampling.LANCZOS)
    up = up.filter(ImageFilter.UnsharpMask(radius=1.1, percent=70, threshold=2))
    save(up, "home-2x.png")

    layout = {
        "width": W,
        "height": H,
        "trackTop": TRACK_TOP,
        "trackBottom": TRACK_BOTTOM,
        "faders": {},
        "mutes": MUTES,
        "channels": CHANNELS,
        "knobs": KNOBS,
        "nav": NAV,
        "profiles": PROFILES,
        "routeCols": ROUTE_COLS,
        "routeRows": ROUTE_ROWS,
        "meters": METERS,
        "presets": {f"Preset{i}": [768, 190 + (i - 1) * 42, 70, 36] for i in range(1, 7)},
        "fx": {
            "megaphone": [1100, 196, 120, 36],
            "robot": [1100, 248, 120, 36],
            "hardtune": [1100, 300, 120, 36],
            "fx": [1100, 340, 120, 32],
        },
        "banks": {"A": [762, 442, 90, 54], "B": [762, 500, 90, 38], "C": [762, 540, 90, 38]},
        "pads": {
            "TopLeft": [868, 438, 68, 48],
            "TopRight": [1024, 438, 68, 48],
            "BottomLeft": [868, 530, 68, 42],
            "BottomRight": [1024, 530, 68, 42],
        },
        "padArt": {
            "TopLeft": [868, 438, 78, 58],
            "TopRight": [1014, 438, 78, 58],
            "BottomLeft": [868, 514, 78, 58],
            "BottomRight": [1014, 514, 78, 58],
        },
        "clear": [938, 488, 84, 42],
        "cough": [1116, 444, 104, 112],
        "profileAdd": [214, 146, 38, 34],
        "profileExport": [256, 146, 46, 34],
        "deckToggle": [1586, 146, 50, 32],
        "deckToggleArt": [1588, 148, 46, 28],
        "deckModel": [1294, 194, 338, 44],
        "deckKeys": [],
        "deckDetect": [1298, 534, 168, 48],
        "deckEdit": [1476, 534, 166, 48],
        "proc": {
            "gate": [800, 698, 340, 40],
            "comp": [800, 740, 340, 40],
            "deess": [800, 782, 340, 40],
            "eq": [800, 824, 340, 40],
            "agc": [800, 866, 340, 40],
        },
        "toggles": {
            "gate": [1076, 704, 54, 26],
            "comp": [1076, 746, 54, 26],
            "deess": [1076, 788, 54, 26],
            "eq": [1076, 830, 54, 26],
            "agc": [1076, 872, 54, 26],
        },
        "window": {
            "min": [1544, 10, 42, 40],
            "max": [1586, 10, 40, 40],
            "close": [1626, 10, 42, 40],
        },
        "drag": [0, 0, 1672, 88],
        "device": [318, 108, 930, 500],
        "navHomeOff": [446, 10, 116, 72],
        "profileCheck": [268, 212, 28, 26],
        "meterMask": "#0a0e19",
        "meterArt": {},
        "knobCapR": KNOB_CAP_R,
        "navLabels": {},
        "profileLabels": {},
    }

    key_x = [1314, 1376, 1438, 1500, 1562]
    key_y = [292, 352, 414]
    for y in key_y:
        for x in key_x:
            layout["deckKeys"].append([x, y, 54, 52])

    for name, spec in FADERS.items():
        cap = cap_sprite(src, spec)
        save(cap, f"cap-{name}.png")
        x, y, w, h = spec["cap"]
        travel = TRACK_BOTTOM - h - TRACK_TOP
        pct = 1 - ((y - TRACK_TOP) / travel)
        volume = max(0, min(255, round(pct * 255)))
        led_files = []
        for i, rect in enumerate(spec["leds"]):
            save(lit_led(src, rect), f"led-{name}-{i}.png")
            save(unlit_led(src, rect), f"led-{name}-{i}-off.png")
            save(full_led(src, rect), f"led-{name}-{i}-full.png")
            led_files.append(rect)
        layout["faders"][name] = {
            "cap": spec["cap"],
            "capSprite": f"cap-{name}.png",
            "capPad": 3,
            "homeVolume": volume,
            "leds": spec["leds"],
            "track": [spec["cx"] - 22, TRACK_TOP, 44, TRACK_BOTTOM - TRACK_TOP],
        }

    for name, spec in KNOBS.items():
        save(knob_sprite(src, spec), f"knob-{name}.png")
        save(knob_base(src, spec), f"knob-{name}-base.png")

    save(check_sprite(src), "check.png")
    save(empty_cell(src), "cell-off.png")
    on = toggle_on(src)
    save(on, "toggle-on.png")
    save(toggle_off(on), "toggle-off.png")
    deck_on = deck_toggle_on(src)
    save(deck_on, "deck-toggle-on.png")
    save(deck_toggle_off(deck_on), "deck-toggle-off.png")
    save(crop(src, [447, 12, 113, 73]).convert("RGBA"), "nav-home-on.png")
    save(crop(src, [24, 200, 278, 48]).convert("RGBA"), "profile-on.png")
    off_nav, _off_box = nav_home_off(src)
    save(off_nav, "nav-home-off.png")
    save(nav_on_bg(src), "nav-on-bg.png")
    save(profile_off(src), "profile-off.png")
    save(profile_on_bg(src), "profile-on-bg.png")
    save(profile_check(src), "profile-check.png")
    for name, rect in METERS.items():
        save(crop(src, rect).convert("RGBA"), f"meter-{name}.png")
        save(unlit_meter(src, rect), f"meter-{name}-off.png")
        layout["meterArt"][name] = rect
    save(crop(src, [318, 150, 220, 80]).convert("RGB"), "panel-crop.png")
    save(crop(src, [40, 12, 362, 70]).convert("RGBA"), "panel-logo.png")

    nav_label_boxes = {
        "home": [447, 18, 113, 58],
        "mixer": [598, 18, 52, 56],
        "routing": [704, 18, 66, 58],
        "effects": [826, 18, 60, 56],
        "sampler": [932, 18, 70, 58],
        "deck": [1040, 16, 100, 58],
        "lighting": [1180, 16, 72, 60],
        "profiles": [1300, 16, 68, 58],
        "settings": [1416, 16, 70, 58],
    }
    for name, box in nav_label_boxes.items():
        save(label_sprite(src, box, 95), f"nav-label-{name}.png")
        layout["navLabels"][name] = box

    for name, x, y, w, h in PROFILES:
        box = [x + 8, y + 6, 200, h - 12]
        save(label_sprite(src, box, 120), f"profile-label-{name}.png")
        layout["profileLabels"][name] = box

    with open(os.path.join(OUT, "layout.json"), "w", encoding="utf-8") as fh:
        json.dump(layout, fh, indent=2)
    with open(os.path.join(OUT, "layout.js"), "w", encoding="utf-8") as fh:
        fh.write("window.SKIN_LAYOUT = ")
        json.dump(layout, fh)
        fh.write(";\n")

    # Annotation preview for alignment checks.
    preview = src.copy()
    draw = ImageDraw.Draw(preview)
    def rect(b, color):
        x, y, w, h = b
        draw.rectangle([x, y, x + w, y + h], outline=color)
    for spec in layout["faders"].values():
        rect(spec["cap"], (255, 255, 0))
        rect(spec["track"], (0, 255, 255))
    for b in layout["mutes"].values():
        rect(b, (255, 0, 255))
    for b in layout["nav"].values():
        rect(b, (0, 255, 0))
    for b in layout["pads"].values():
        rect(b, (255, 180, 0))
    rect(layout["clear"], (255, 0, 0))
    rect(layout["cough"], (0, 200, 255))
    preview.save("/tmp/goxlr-skin/annotated.png")
    print("volumes", {k: v["homeVolume"] for k, v in layout["faders"].items()})
    print("skin written", OUT)


if __name__ == "__main__":
    main()
