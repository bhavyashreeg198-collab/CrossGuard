import asyncio
from playwright.async_api import async_playwright
import os

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page()
        html = """<!DOCTYPE html>
<html>
<head>
<style>
body { font-family: "Times New Roman", serif; font-size: 14pt; margin: 0; }
.page { page-break-after: always; height: 95vh; padding: 20px; box-sizing: border-box; }
</style>
</head>
<body>
<div class="page"><h1>Cover Page (Should have no number)</h1></div>
<div class="page"><h1>Page 2</h1></div>
<div class="page"><h1>Page 3</h1></div>
</body>
</html>"""
        await page.set_content(html)
        await page.pdf(
            path="test_output.pdf",
            format="A4",
            margin={"top": "20mm", "bottom": "20mm", "left": "20mm", "right": "20mm"},
            display_header_footer=True,
            header_template="<div></div>",
            footer_template="""<div style="font-size: 10pt; font-family: 'Times New Roman', serif; width: 100%; text-align: center;"><span class="pageNumber"></span></div>"""
        )
        await browser.close()
    print("PDF generated. Size:", os.path.getsize("test_output.pdf"))

if __name__ == "__main__":
    asyncio.run(main())

