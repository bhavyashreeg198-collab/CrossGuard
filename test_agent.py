"""Quick debug test for the agent pipeline."""
import sys
sys.path.insert(0, "backend")
from agent import observe_page, classify_question, solve_with_fallback, execute_answer, click_navigation_button
from playwright.sync_api import sync_playwright

print("Starting Playwright...")
with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    page = browser.new_page()
    print("Navigating to test page...")
    page.goto("http://localhost:8080/index.html", wait_until="networkidle", timeout=15000)
    print("Page loaded. Title:", page.title())

    print("\n--- OBSERVE ---")
    state = observe_page(page)
    if not state:
        print("OBSERVE FAILED")
        browser.close()
        sys.exit(1)

    print("Radio buttons:", len(state.get("radio_buttons", [])))
    for r in state.get("radio_buttons", []):
        print("  Radio:", r.get("name"), r.get("value"), "label:", r.get("label"), "sel:", r.get("selector"))
    print("Checkboxes:", len(state.get("checkboxes", [])))
    for c in state.get("checkboxes", []):
        print("  Checkbox:", c.get("name"), c.get("value"), "label:", c.get("label"))
    print("Text inputs:", len(state.get("text_inputs", [])))
    print("Textareas:", len(state.get("textareas", [])))
    print("Buttons:", len(state.get("buttons", [])))
    for b in state.get("buttons", []):
        print("  Button:", b.get("text"))
    print("Headings:", [h.get("text", "") for h in state.get("headings", [])])
    print("Paragraphs (first 3):", state.get("paragraphs", [])[:3])

    print("\n--- CLASSIFY ---")
    q = classify_question(state)
    if q:
        print("Type:", q["question_type"])
        print("Text:", q["question_text"])
        print("Options:", q.get("options", []))
    else:
        print("NO QUESTION DETECTED!")
        print("Visible text (first 500):", state.get("visible_text", "")[:500])

    if q:
        print("\n--- SOLVE (fallback) ---")
        answer = solve_with_fallback(q)
        print("Answer:", answer.get("answer"))
        print("Confidence:", answer.get("confidence"))

        print("\n--- EXECUTE ---")
        execute_answer(page, answer, q)
        print("Executed!")

        import time
        time.sleep(0.5)

        print("\n--- NAVIGATE ---")
        clicked = click_navigation_button(page)
        print("Clicked nav button:", clicked)

        if clicked:
            time.sleep(1)
            print("\n--- QUESTION 2 ---")
            state2 = observe_page(page)
            q2 = classify_question(state2) if state2 else None
            if q2:
                print("Type:", q2["question_type"])
                print("Text:", q2["question_text"])
                print("Options count:", len(q2.get("options", [])))
                for o in q2.get("options", []):
                    print("  Option:", o.get("text"), "sel:", o.get("selector"))
            else:
                print("No Q2 detected")
                if state2:
                    print("Radios:", len(state2.get("radio_buttons", [])))
                    print("Checkboxes:", len(state2.get("checkboxes", [])))
                    print("Visible (300):", state2.get("visible_text", "")[:300])

    browser.close()
print("\nDone.")
