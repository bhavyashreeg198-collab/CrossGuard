import os
import sys
import base64
import subprocess
import PyPDF2

def get_base64_image(path):
    if os.path.exists(path):
        with open(path, "rb") as f:
            ext = os.path.splitext(path)[1].lower().replace(".", "")
            if ext == "jpg":
                ext = "jpeg"
            return f"data:image/{ext};base64,{base64.b64encode(f.read()).decode('utf-8')}"
    return ""

logo_left = get_base64_image("docx_media/image18.jpg")
logo_right = get_base64_image("docx_media/image20.png")

# Read template
with open("report_body.html", "r", encoding="utf-8") as f:
    template = f.read()

final_html = template.replace("__LOGO_LEFT__", logo_left).replace("__LOGO_RIGHT__", logo_right)

with open("CrossGuard_Report.html", "w", encoding="utf-8") as f:
    f.write(final_html)

print("Generated CrossGuard_Report.html successfully! Size:", os.path.getsize("CrossGuard_Report.html"))

# Compile to PDF
pdf_path = os.path.abspath("CrossGuard_Project_Report.pdf")
html_path = os.path.abspath("CrossGuard_Report.html")
chrome_path = r"C:\Program Files\Google\Chrome\Application\chrome.exe"

print("Compiling PDF with Google Chrome Headless...")
res = subprocess.run([
    chrome_path,
    "--headless",
    "--no-sandbox",
    "--disable-gpu",
    "--no-pdf-header-footer",
    f"--print-to-pdf={pdf_path}",
    f"file:///{html_path.replace(os.sep, '/')}"
], capture_output=True, text=True)

print("Chrome return code:", res.returncode)
if os.path.exists(pdf_path):
    print("SUCCESS: CrossGuard_Project_Report.pdf generated!")
    print("File size:", os.path.getsize(pdf_path), "bytes")
    reader = PyPDF2.PdfReader(pdf_path)
    total_pages = len(reader.pages)
    print("Total Pages in Report:", total_pages)
    print("Page 1 (Cover) excerpt:", repr(reader.pages[0].extract_text()[:150]))
    if total_pages > 1:
        print("Page 2 excerpt:", repr(reader.pages[1].extract_text()[:150]))
        print(f"Final Page ({total_pages}) excerpt:", repr(reader.pages[-1].extract_text()[:150]))
else:
    print("ERROR: PDF was not created. Stderr:", res.stderr)

