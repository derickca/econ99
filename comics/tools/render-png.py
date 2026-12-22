#!/usr/bin/env python3
"""Render one or more assembled strip.svg files to crisp strip.png files using Playwright Chromium."""
import os
import sys
from playwright.sync_api import sync_playwright

def main():
    args = sys.argv[1:]
    make_png = "--png" in args
    svg_paths = [a for a in args if a != "--png"]
    if not svg_paths:
        print("Usage: python3 comics/tools/render-png.py [--png] <strip.svg> [...]", file=sys.stderr)
        sys.exit(1)

    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1920, "height": 800}, device_scale_factor=2 if make_png else 1)
        for svg_path in svg_paths:
            abs_svg = os.path.abspath(svg_path)
            base = os.path.splitext(abs_svg)[0]
            page.goto(f"file://{abs_svg}", wait_until="load")
            svg_el = page.locator("svg").first
            out_jpg = base + ".jpg"
            svg_el.screenshot(path=out_jpg, type="jpeg", quality=90)
            print(f"Rendered {os.path.relpath(out_jpg)}")
            if make_png:
                out_png = base + ".png"
                svg_el.screenshot(path=out_png)
                print(f"Rendered {os.path.relpath(out_png)}")
        browser.close()

if __name__ == "__main__":
    main()
