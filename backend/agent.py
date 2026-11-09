"""
AI Web Agent - Complete agent pipeline.
Handles: observe -> classify -> solve -> verify -> execute -> navigate -> repeat
"""

import json
import time
import re

# JavaScript to extract full page state from DOM
EXTRACT_PAGE_STATE_JS = """
() => {
    const state = {
        title: document.title || '',
        url: window.location.href,
        visible_text: '',
        headings: [],
        paragraphs: [],
        labels: [],
        radio_buttons: [],
        checkboxes: [],
        text_inputs: [],
        textareas: [],
        selects: [],
        buttons: [],
        contenteditable: []
    };

    try {
        // Get all visible text
        const walker = document.createTreeWalker(
            document.body, NodeFilter.SHOW_TEXT, {
                acceptNode: (node) => {
                    const el = node.parentElement;
                    if (!el) return NodeFilter.FILTER_REJECT;
                    const style = window.getComputedStyle(el);
                    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0')
                        return NodeFilter.FILTER_REJECT;
                    if (['SCRIPT','STYLE','NOSCRIPT'].includes(el.tagName))
                        return NodeFilter.FILTER_REJECT;
                    return NodeFilter.FILTER_ACCEPT;
                }
            }
        );
        const texts = [];
        while (walker.nextNode()) {
            const t = walker.currentNode.textContent.trim();
            if (t) texts.push(t);
        }
        state.visible_text = texts.join('\\n');
    } catch(e) {}

    try {
        document.querySelectorAll('h1,h2,h3,h4,h5,h6').forEach(el => {
            if (el.offsetParent !== null) {
                state.headings.push({tag: el.tagName, text: el.textContent.trim()});
            }
        });
    } catch(e) {}

    try {
        document.querySelectorAll('p, legend, .question-text, .question').forEach(el => {
            if (el.offsetParent !== null && el.textContent.trim().length > 5) {
                state.paragraphs.push(el.textContent.trim());
            }
        });
    } catch(e) {}

    try {
        document.querySelectorAll('label').forEach(el => {
            if (el.offsetParent !== null) {
                state.labels.push({text: el.textContent.trim(), for: el.getAttribute('for') || ''});
            }
        });
    } catch(e) {}

    function getSelector(el) {
        if (el.id) return '#' + CSS.escape(el.id);
        if (el.name && el.type) {
            const base = el.tagName.toLowerCase() + '[name="' + el.name + '"]';
            if (el.type === 'radio' || el.type === 'checkbox') {
                return base + '[value="' + (el.value || '') + '"]';
            }
            return base;
        }
        // Fallback: nth-of-type
        let path = [];
        let current = el;
        while (current && current !== document.body) {
            let tag = current.tagName.toLowerCase();
            let idx = 1;
            let sib = current.previousElementSibling;
            while (sib) {
                if (sib.tagName === current.tagName) idx++;
                sib = sib.previousElementSibling;
            }
            path.unshift(tag + ':nth-of-type(' + idx + ')');
            current = current.parentElement;
        }
        return path.join(' > ');
    }

    function getLabel(el) {
        // 1. Check for associated label
        if (el.id) {
            const label = document.querySelector('label[for="' + el.id + '"]');
            if (label) return label.textContent.trim();
        }
        // 2. Check parent label
        const parentLabel = el.closest('label');
        if (parentLabel) {
            // Get text excluding the input element itself
            let text = '';
            parentLabel.childNodes.forEach(n => {
                if (n.nodeType === 3) text += n.textContent;
                else if (n !== el && n.nodeType === 1) text += n.textContent;
            });
            return text.trim();
        }
        // 3. aria-label
        if (el.getAttribute('aria-label')) return el.getAttribute('aria-label');
        // 4. Adjacent text
        const next = el.nextSibling;
        if (next && next.nodeType === 3) return next.textContent.trim();
        const nextEl = el.nextElementSibling;
        if (nextEl && (nextEl.tagName === 'SPAN' || nextEl.tagName === 'LABEL'))
            return nextEl.textContent.trim();
        return el.value || '';
    }

    try {
        document.querySelectorAll('input[type="radio"]').forEach(el => {
            if (el.offsetParent !== null || (el.closest('label') && el.closest('label').offsetParent !== null)) {
                state.radio_buttons.push({
                    name: el.name || '',
                    value: el.value || '',
                    label: getLabel(el),
                    selector: getSelector(el),
                    checked: el.checked
                });
            }
        });
    } catch(e) {}

    try {
        document.querySelectorAll('input[type="checkbox"]').forEach(el => {
            if (el.offsetParent !== null || (el.closest('label') && el.closest('label').offsetParent !== null)) {
                state.checkboxes.push({
                    name: el.name || '',
                    value: el.value || '',
                    label: getLabel(el),
                    selector: getSelector(el),
                    checked: el.checked
                });
            }
        });
    } catch(e) {}

    try {
        document.querySelectorAll('input[type="text"], input[type="number"], input[type="email"], input[type="search"], input:not([type])').forEach(el => {
            if (el.offsetParent !== null && !el.closest('[style*="display: none"]')) {
                const t = (el.type || 'text').toLowerCase();
                if (t !== 'hidden' && t !== 'submit' && t !== 'button' && t !== 'radio' && t !== 'checkbox') {
                    state.text_inputs.push({
                        name: el.name || '',
                        value: el.value || '',
                        placeholder: el.placeholder || '',
                        selector: getSelector(el),
                        type: t,
                        label: getLabel(el)
                    });
                }
            }
        });
    } catch(e) {}

    try {
        document.querySelectorAll('textarea').forEach(el => {
            if (el.offsetParent !== null) {
                state.textareas.push({
                    name: el.name || '',
                    value: el.value || '',
                    placeholder: el.placeholder || '',
                    selector: getSelector(el),
                    label: getLabel(el)
                });
            }
        });
    } catch(e) {}

    try {
        document.querySelectorAll('select').forEach(el => {
            if (el.offsetParent !== null) {
                const opts = [];
                el.querySelectorAll('option').forEach(o => {
                    opts.push({value: o.value, text: o.textContent.trim(), selected: o.selected});
                });
                state.selects.push({
                    name: el.name || '',
                    selector: getSelector(el),
                    options: opts
                });
            }
        });
    } catch(e) {}

    try {
        document.querySelectorAll('button, input[type="submit"], input[type="button"]').forEach(el => {
            if (el.offsetParent !== null) {
                state.buttons.push({
                    text: (el.textContent || el.value || '').trim(),
                    selector: getSelector(el),
                    type: el.type || 'button'
                });
            }
        });
    } catch(e) {}

    try {
        document.querySelectorAll('[contenteditable="true"]').forEach(el => {
            if (el.offsetParent !== null) {
                state.contenteditable.push({
                    text: el.textContent || '',
                    selector: getSelector(el)
                });
            }
        });
    } catch(e) {}

    return state;
}
"""


def observe_page(page):
    """Extract the full page state from the DOM."""
    try:
        state = page.evaluate(EXTRACT_PAGE_STATE_JS)
        return state
    except Exception as e:
        print(f"[ERROR] observe_page: {e}")
        return None


def classify_question(page_state):
    """Classify the question type based on page elements."""
    if not page_state:
        return None

    radios = page_state.get("radio_buttons", [])
    checkboxes = page_state.get("checkboxes", [])
    text_inputs = page_state.get("text_inputs", [])
    textareas = page_state.get("textareas", [])
    selects = page_state.get("selects", [])

    # Filter out hidden/irrelevant inputs
    text_inputs = [t for t in text_inputs if t.get("type") not in ("hidden", "search")]

    # No interactive elements found
    if not radios and not checkboxes and not text_inputs and not textareas and not selects:
        return None

    # Extract question text from the page
    question_text = extract_question_text(page_state)
    if not question_text:
        question_text = "Unknown question"

    question_lower = question_text.lower()

    # Classify based on available controls
    if radios:
        # Group radios by name
        groups = {}
        for r in radios:
            name = r.get("name", "default")
            if name not in groups:
                groups[name] = []
            groups[name].append(r)

        # Use the first/largest group
        group_name = max(groups, key=lambda k: len(groups[k]))
        options = groups[group_name]

        # Check if True/False
        option_texts = [o.get("label", "").strip().lower() for o in options]
        is_tf = (
            len(options) == 2 and
            (
                (set(option_texts) == {"true", "false"}) or
                ("true" in option_texts and "false" in option_texts) or
                "true or false" in question_lower or
                "true/false" in question_lower
            )
        )

        if is_tf:
            return {
                "question_type": "true_false",
                "question_text": question_text,
                "options": [
                    {"id": str(i), "text": o.get("label", o.get("value", "")), "selector": o["selector"], "value": o.get("value", "")}
                    for i, o in enumerate(options)
                ]
            }
        else:
            return {
                "question_type": "single_mcq",
                "question_text": question_text,
                "options": [
                    {"id": str(i), "text": o.get("label", o.get("value", "")), "selector": o["selector"], "value": o.get("value", "")}
                    for i, o in enumerate(options)
                ]
            }

    elif checkboxes:
        return {
            "question_type": "multiple_mcq",
            "question_text": question_text,
            "options": [
                {"id": str(i), "text": c.get("label", c.get("value", "")), "selector": c["selector"], "value": c.get("value", "")}
                for i, c in enumerate(checkboxes)
            ]
        }

    elif textareas:
        ta = textareas[0]
        # Check if it's a code question
        code_keywords = ["write", "code", "function", "program", "script", "implement", "class", "def ", "algorithm"]
        is_code = any(kw in question_lower for kw in code_keywords)

        return {
            "question_type": "code_generation" if is_code else "short_answer",
            "question_text": question_text,
            "input_selector": ta["selector"],
            "options": []
        }

    elif text_inputs:
        ti = text_inputs[0]
        return {
            "question_type": "short_answer",
            "question_text": question_text,
            "input_selector": ti["selector"],
            "options": []
        }

    elif selects:
        sel = selects[0]
        return {
            "question_type": "dropdown_select",
            "question_text": question_text,
            "input_selector": sel["selector"],
            "options": [
                {"id": str(i), "text": o["text"], "value": o["value"]}
                for i, o in enumerate(sel.get("options", []))
            ]
        }

    return None


def extract_question_text(page_state):
    """Extract the main question text from page state."""
    candidates = []

    # Headings are strong candidates
    for h in page_state.get("headings", []):
        text = h.get("text", "").strip()
        if text and len(text) > 10:
            # Skip generic headings
            lower = text.lower()
            if not any(skip in lower for skip in ["quiz", "test", "exam", "welcome", "question complete", "quiz complete"]):
                candidates.append(text)

    # Paragraphs
    for p in page_state.get("paragraphs", []):
        text = p.strip()
        if text and len(text) > 15:
            # Question-like text often ends with ? or contains question words
            if "?" in text or any(w in text.lower() for w in ["what", "which", "how", "why", "when", "where", "who", "select", "choose", "write", "true or false", "calculate", "find", "determine"]):
                candidates.insert(0, text)  # Prioritize
            elif len(text) > 20:
                candidates.append(text)

    # Labels that look like questions
    for l in page_state.get("labels", []):
        text = l.get("text", "").strip()
        if text and len(text) > 20 and "?" in text:
            candidates.insert(0, text)

    # Try visible_text as last resort
    if not candidates:
        visible = page_state.get("visible_text", "")
        lines = [l.strip() for l in visible.split("\n") if l.strip() and len(l.strip()) > 15]
        for line in lines[:10]:
            if "?" in line or len(line) > 30:
                candidates.append(line)
                break

    if candidates:
        # Return the best candidate (first one, which is prioritized by question marks)
        return candidates[0]

    return None


def solve_question(question, settings):
    """Solve a question using Ollama or fallback."""
    q_type = question["question_type"]
    q_text = question["question_text"]
    options = question.get("options", [])

    # Try Ollama first
    try:
        answer = solve_with_ollama(question, settings)
        if answer:
            return answer
    except Exception as e:
        print(f"[WARN] Ollama failed: {e}")

    # Fallback to rule-based
    return solve_with_fallback(question)


def solve_with_ollama(question, settings):
    """Solve using Ollama API."""
    import ollama as ollama_client

    model = settings.get("model", "llama3.1")
    prompt = build_prompt(question)

    try:
        response = ollama_client.chat(
            model=model,
            messages=[
                {
                    "role": "system",
                    "content": (
                        "You are an expert question-answering AI. You must return ONLY valid JSON with no other text. "
                        "Be accurate and thorough. Pay close attention to keywords like NOT, EXCEPT, INCORRECT, ALL THAT APPLY, "
                        "TRUE, FALSE in the question."
                    )
                },
                {"role": "user", "content": prompt}
            ],
            format="json"
        )
        result = json.loads(response.message.content)

        # Normalize the result
        answer = result.get("answer", "")
        confidence = float(result.get("confidence", 0.8))
        reasoning = result.get("reasoning", "")

        return {
            "question_type": question["question_type"],
            "question": question["question_text"],
            "answer": answer,
            "confidence": min(1.0, max(0.0, confidence)),
            "reasoning": reasoning,
            "options": question.get("options", [])
        }
    except Exception as e:
        print(f"[WARN] Ollama error: {e}")
        return None


def solve_with_fallback(question):
    """Rule-based fallback solver when Ollama is unavailable."""
    q_type = question["question_type"]
    q_text = question["question_text"].lower()
    options = question.get("options", [])

    if q_type == "single_mcq":
        # Simple heuristic: try to match keywords
        best_idx = 0
        best_score = 0
        for i, opt in enumerate(options):
            score = 0
            opt_text = opt.get("text", "").lower()
            # Common knowledge patterns
            if "paris" in opt_text and "france" in q_text:
                score = 10
            elif "true" in opt_text and ("true" in q_text or "correct" in q_text):
                score = 5
            if score > best_score:
                best_score = score
                best_idx = i
        return {
            "question_type": q_type,
            "question": question["question_text"],
            "answer": str(best_idx),
            "confidence": 0.4 if best_score > 0 else 0.2,
            "reasoning": "Fallback: AI model unavailable. Using heuristic matching.",
            "options": options
        }

    elif q_type == "multiple_mcq":
        # Select options that seem like valid answers
        selected = []
        for i, opt in enumerate(options):
            opt_text = opt.get("text", "").lower()
            # For programming language question
            if any(lang in opt_text for lang in ["python", "java", "c++", "c#", "javascript", "ruby", "go", "rust", "swift", "kotlin"]):
                selected.append(str(i))
        if not selected:
            selected = ["0"]
        return {
            "question_type": q_type,
            "question": question["question_text"],
            "answer": selected,
            "confidence": 0.3,
            "reasoning": "Fallback: AI model unavailable. Using keyword matching.",
            "options": options
        }

    elif q_type == "true_false":
        answer = "True"
        # Remove the "True or False:" prefix before checking for negation keywords
        clean_q = re.sub(r"(?i)true\s*(or|/)\s*false\s*[:.]?\s*", "", q_text).strip()
        negation_words = ["not ", "never ", " incorrect", "doesn't", "cannot", "isn't", "aren't", "won't", "no "]
        if any(w in clean_q for w in negation_words):
            answer = "False"
        return {
            "question_type": q_type,
            "question": question["question_text"],
            "answer": answer,
            "confidence": 0.5,
            "reasoning": "Fallback: AI model unavailable. Using keyword analysis.",
            "options": options
        }

    elif q_type == "code_generation":
        # Try to generate simple code based on question
        code = generate_fallback_code(question["question_text"])
        return {
            "question_type": q_type,
            "question": question["question_text"],
            "answer": code,
            "confidence": 0.3,
            "reasoning": "Fallback: AI model unavailable. Generated template code.",
            "options": []
        }

    else:
        # short_answer and others
        return {
            "question_type": q_type,
            "question": question["question_text"],
            "answer": extract_likely_answer(q_text),
            "confidence": 0.3,
            "reasoning": "Fallback: AI model unavailable. Best guess from question text.",
            "options": []
        }


def generate_fallback_code(question_text):
    """Generate simple fallback code based on question keywords."""
    q = question_text.lower()
    if "add" in q and ("number" in q or "sum" in q):
        return "def add_numbers(a, b):\n    return a + b"
    if "hello" in q and "world" in q:
        return 'print("Hello, World!")'
    if "factorial" in q:
        return "def factorial(n):\n    if n <= 1:\n        return 1\n    return n * factorial(n - 1)"
    if "fibonacci" in q:
        return "def fibonacci(n):\n    if n <= 1:\n        return n\n    return fibonacci(n-1) + fibonacci(n-2)"
    if "reverse" in q and "string" in q:
        return "def reverse_string(s):\n    return s[::-1]"
    if "sort" in q:
        return "def sort_list(lst):\n    return sorted(lst)"
    return "# Solution\npass"


def extract_likely_answer(question_text):
    """Try to extract a likely answer from the question text itself."""
    q = question_text.lower()
    # Common acronym questions
    if "cpu" in q and "stand for" in q:
        return "Central Processing Unit"
    if "ram" in q and "stand for" in q:
        return "Random Access Memory"
    if "html" in q and "stand for" in q:
        return "HyperText Markup Language"
    if "css" in q and "stand for" in q:
        return "Cascading Style Sheets"
    if "capital" in q and "france" in q:
        return "Paris"
    return "Unable to determine answer without AI model"


def build_prompt(question):
    """Build an AI prompt for the question."""
    q_type = question["question_type"]
    q_text = question["question_text"]
    options = question.get("options", [])

    if q_type == "single_mcq":
        opts_str = "\n".join([f"{i}) {o.get('text', o.get('value', ''))}" for i, o in enumerate(options)])
        return (
            f"Question: {q_text}\n\n"
            f"Options:\n{opts_str}\n\n"
            f'Return JSON: {{"answer": "<option_number>", "confidence": 0.0-1.0, "reasoning": "brief explanation"}}\n'
            f"Choose exactly ONE correct answer. The answer must be the option NUMBER (0, 1, 2, etc.)."
        )

    elif q_type == "multiple_mcq":
        opts_str = "\n".join([f"{i}) {o.get('text', o.get('value', ''))}" for i, o in enumerate(options)])
        return (
            f"Question: {q_text}\n\n"
            f"Options:\n{opts_str}\n\n"
            f'Return JSON: {{"answer": ["<num1>", "<num2>", ...], "confidence": 0.0-1.0, "reasoning": "brief explanation"}}\n'
            f"Select ALL correct answers. Pay attention to keywords: 'select all', 'which are true/false', 'except', 'not', 'incorrect'.\n"
            f"Answer with option NUMBERS (0, 1, 2, etc.)."
        )

    elif q_type == "true_false":
        return (
            f"Question: {q_text}\n\n"
            f'Return JSON: {{"answer": "True" or "False", "confidence": 0.0-1.0, "reasoning": "brief explanation"}}\n'
            f"Answer must be exactly 'True' or 'False'."
        )

    elif q_type == "code_generation":
        return (
            f"Question: {q_text}\n\n"
            f'Return JSON: {{"answer": "<your_code>", "language": "python", "confidence": 0.0-1.0, "reasoning": "brief explanation"}}\n'
            f"Write clean, working code. Do NOT include markdown formatting, code fences, or backticks. Just raw code."
        )

    else:  # short_answer, fill_in_the_blank, numerical
        return (
            f"Question: {q_text}\n\n"
            f'Return JSON: {{"answer": "<your_answer>", "confidence": 0.0-1.0, "reasoning": "brief explanation"}}\n'
            f"Provide a concise, accurate answer."
        )


def verify_answer(answer, question):
    """Verify the answer before execution."""
    q_type = question["question_type"]
    options = question.get("options", [])
    confidence = answer.get("confidence", 0.5)
    answer_val = answer.get("answer", "")

    if q_type == "single_mcq":
        # Check answer ID is valid
        try:
            idx = int(answer_val)
            if idx < 0 or idx >= len(options):
                answer["confidence"] = max(0.1, confidence - 0.3)
                answer["answer"] = "0"
        except (ValueError, TypeError):
            # Try to match by text
            matched = False
            for i, opt in enumerate(options):
                if str(answer_val).lower() in opt.get("text", "").lower():
                    answer["answer"] = str(i)
                    matched = True
                    break
            if not matched:
                answer["answer"] = "0"
                answer["confidence"] = max(0.1, confidence - 0.3)

    elif q_type == "multiple_mcq":
        if isinstance(answer_val, str):
            answer["answer"] = [answer_val]
        valid = []
        for a in answer.get("answer", []):
            try:
                idx = int(a)
                if 0 <= idx < len(options):
                    valid.append(str(idx))
            except (ValueError, TypeError):
                # Try text matching
                for i, opt in enumerate(options):
                    if str(a).lower() in opt.get("text", "").lower():
                        valid.append(str(i))
                        break
        if valid:
            answer["answer"] = valid
        else:
            answer["answer"] = ["0"]
            answer["confidence"] = 0.1

        # Check for NOT/EXCEPT keywords
        q_text = question.get("question_text", "").lower()
        invert_keywords = ["not ", "except", "incorrect", "false statement", "isn't", "aren't"]
        if any(kw in q_text for kw in invert_keywords):
            answer["reasoning"] = (answer.get("reasoning", "") + " [WARNING: Question may contain negation keywords.]")

    elif q_type == "true_false":
        if answer_val not in ("True", "False"):
            if str(answer_val).lower() in ("true", "t", "yes", "1"):
                answer["answer"] = "True"
            elif str(answer_val).lower() in ("false", "f", "no", "0"):
                answer["answer"] = "False"
            else:
                answer["answer"] = "True"
                answer["confidence"] = 0.3

    elif q_type in ("short_answer", "code_generation"):
        if not answer_val or not str(answer_val).strip():
            answer["confidence"] = 0.1

    return answer


def execute_answer(page, answer, question):
    """Execute the answer on the page using Playwright."""
    q_type = question["question_type"]
    answer_val = answer.get("answer", "")
    options = question.get("options", [])

    try:
        if q_type == "single_mcq":
            idx = int(answer_val)
            if 0 <= idx < len(options):
                selector = options[idx]["selector"]
                try:
                    page.click(selector, timeout=5000)
                except Exception:
                    # Try clicking the label instead
                    try:
                        page.locator(selector).click(timeout=5000)
                    except Exception as e2:
                        print(f"[ERROR] Could not click radio: {e2}")

        elif q_type == "multiple_mcq":
            answers = answer_val if isinstance(answer_val, list) else [answer_val]
            for a in answers:
                try:
                    idx = int(a)
                    if 0 <= idx < len(options):
                        selector = options[idx]["selector"]
                        try:
                            page.click(selector, timeout=5000)
                        except Exception:
                            page.locator(selector).click(timeout=5000)
                        time.sleep(0.3)
                except (ValueError, TypeError) as e:
                    print(f"[ERROR] Invalid answer index: {a} - {e}")

        elif q_type == "true_false":
            target_text = str(answer_val).strip()
            clicked = False
            for opt in options:
                opt_text = opt.get("text", "").strip()
                if opt_text.lower() == target_text.lower():
                    try:
                        page.click(opt["selector"], timeout=5000)
                        clicked = True
                    except Exception:
                        try:
                            page.locator(opt["selector"]).click(timeout=5000)
                            clicked = True
                        except Exception:
                            pass
                    break
            if not clicked and options:
                # Fallback: click first option that matches
                for opt in options:
                    if target_text.lower() in opt.get("text", "").lower() or target_text.lower() in opt.get("value", "").lower():
                        try:
                            page.click(opt["selector"], timeout=5000)
                        except Exception:
                            page.locator(opt["selector"]).click(timeout=5000)
                        break

        elif q_type in ("short_answer", "code_generation"):
            selector = question.get("input_selector", "")
            if selector:
                try:
                    page.fill(selector, str(answer_val), timeout=5000)
                except Exception:
                    try:
                        page.locator(selector).fill(str(answer_val), timeout=5000)
                    except Exception:
                        # Try click + type
                        try:
                            page.click(selector, timeout=3000)
                            page.keyboard.type(str(answer_val))
                        except Exception as e:
                            print(f"[ERROR] Could not type answer: {e}")

        elif q_type == "dropdown_select":
            selector = question.get("input_selector", "")
            if selector:
                try:
                    page.select_option(selector, value=str(answer_val), timeout=5000)
                except Exception:
                    try:
                        page.select_option(selector, label=str(answer_val), timeout=5000)
                    except Exception as e:
                        print(f"[ERROR] Could not select option: {e}")

    except Exception as e:
        print(f"[ERROR] execute_answer: {e}")


def click_navigation_button(page):
    """Find and click Next/Continue/Submit buttons."""
    nav_texts = [
        "Next", "Continue", "Submit", "Finish", "Done",
        "Proceed", "Next Question", "Submit Quiz", "Submit Answers",
        "Next >", "Continue >", "Go"
    ]

    # Try buttons first
    for text in nav_texts:
        try:
            btn = page.get_by_role("button", name=text, exact=False)
            if btn.count() > 0 and btn.first.is_visible():
                btn.first.click()
                return True
        except Exception:
            pass

    # Try links
    for text in nav_texts:
        try:
            link = page.get_by_role("link", name=text, exact=False)
            if link.count() > 0 and link.first.is_visible():
                link.first.click()
                return True
        except Exception:
            pass

    # Try input[type=submit]
    try:
        submits = page.locator("input[type='submit']")
        if submits.count() > 0 and submits.first.is_visible():
            submits.first.click()
            return True
    except Exception:
        pass

    return False


def run_agent(session):
    """Main agent loop."""
    from playwright.sync_api import sync_playwright

    with sync_playwright() as p:
        browser_name = session.settings.get("browser", "chromium")
        browser_type = getattr(p, browser_name, p.chromium)
        browser = browser_type.launch(headless=False)
        page = browser.new_page()

        try:
            session.log("Launching browser...")
            page.goto(session.url, wait_until="networkidle", timeout=30000)
            session.log("Page loaded successfully.", "success")

            max_questions = session.settings.get("maxQuestions", 20)
            question_num = 0
            consecutive_failures = 0

            while session.is_active() and question_num < max_questions:
                if session.should_stop():
                    session.log("Agent stopped by user.", "warning")
                    break

                session.wait_if_paused()
                if session.should_stop():
                    break

                # 1. OBSERVE
                session.log("Observing page...")
                page_state = observe_page(page)

                if not page_state:
                    session.log("Could not read page state.", "warning")
                    consecutive_failures += 1
                    if consecutive_failures >= 3:
                        session.log("Too many failures. Stopping.", "warning")
                        break
                    time.sleep(2)
                    continue

                # 2. CLASSIFY
                question = classify_question(page_state)

                if question is None:
                    # Check if quiz is complete
                    visible = page_state.get("visible_text", "").lower()
                    if any(phrase in visible for phrase in ["quiz complete", "congratulations", "thank you", "score", "results", "finished"]):
                        session.log("Quiz appears to be complete!", "success")
                        break

                    # Try to find a navigation button
                    if click_navigation_button(page):
                        session.log("No question found. Clicked navigation button.", "info")
                        try:
                            page.wait_for_load_state("networkidle", timeout=10000)
                        except Exception:
                            pass
                        time.sleep(1)
                        consecutive_failures = 0
                        continue
                    else:
                        consecutive_failures += 1
                        if consecutive_failures >= 3:
                            session.log("No questions or navigation buttons found. Stopping.", "info")
                            break
                        time.sleep(2)
                        continue

                consecutive_failures = 0
                question_num += 1
                session.current_question = question

                q_display = question["question_text"]
                if len(q_display) > 80:
                    q_display = q_display[:80] + "..."
                session.log(f"Question {question_num}: {q_display}")
                session.emit("question", {
                    "number": question_num,
                    "type": question["question_type"],
                    "text": question["question_text"],
                    "options": question.get("options", []),
                })

                # 3. SOLVE
                session.log(f"Solving ({question['question_type']})...")
                answer = solve_question(question, session.settings)
                session.current_answer = answer

                conf_pct = int(answer.get("confidence", 0) * 100)
                ans_display = str(answer.get("answer", ""))
                if len(ans_display) > 100:
                    ans_display = ans_display[:100] + "..."
                session.log(f"Answer: {ans_display}  (Confidence: {conf_pct}%)", "success")
                session.emit("answer", answer)

                # 4. VERIFY
                verified = verify_answer(answer, question)

                # 5. Check confidence threshold
                threshold = session.settings.get("confidenceThreshold", 0.5)
                if verified["confidence"] < threshold:
                    session.log(f"Low confidence ({int(verified['confidence'] * 100)}%). Continuing anyway for MVP.", "warning")

                if session.should_stop():
                    break

                # 6. EXECUTE
                session.log("Executing answer...")
                execute_answer(page, verified, question)
                session.log("Answer applied.", "success")
                session.questions_answered += 1

                # 7. NAVIGATE
                time.sleep(1)

                if session.should_stop():
                    break

                if click_navigation_button(page):
                    session.log("Clicked Next/Continue.", "info")
                    try:
                        page.wait_for_load_state("networkidle", timeout=10000)
                    except Exception:
                        pass
                    time.sleep(1.5)
                else:
                    session.log("No navigation button found. May be the last question.", "info")
                    # Check if there are more questions visible
                    time.sleep(2)
                    new_state = observe_page(page)
                    if new_state:
                        new_q = classify_question(new_state)
                        if new_q is None:
                            session.log("No more questions detected.", "info")
                            break
                    else:
                        break

            session.log("All questions processed.", "success")
            session.complete("All questions processed.")

        except Exception as e:
            session.log(f"Error: {str(e)}", "warning")
            import traceback
            traceback.print_exc()
            sys.stdout.flush()
            session.complete(f"Session ended: {str(e)}")
        finally:
            try:
                browser.close()
                print("[AGENT] Browser closed.", flush=True)
            except Exception:
                pass
