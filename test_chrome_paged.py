import subprocess
import os
import PyPDF2

pdf_path = os.path.abspath("test_paged.pdf")
html_path = os.path.abspath("test_paged.html")
chrome_path = r"C:\Program Files\Google\Chrome\Application\chrome.exe"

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
print("Stderr:", res.stderr)
print("Stdout:", res.stdout)
print("File exists:", os.path.exists(pdf_path))

if os.path.exists(pdf_path):
    reader = PyPDF2.PdfReader(pdf_path)
    print("Total pages in PDF:", len(reader.pages))
    for idx, page in enumerate(reader.pages):
        print(f"Page {idx+1} text content:")
        print(repr(page.extract_text()))
