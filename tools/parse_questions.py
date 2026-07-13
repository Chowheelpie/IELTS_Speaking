import json
import re

RAW_PATH = "tools/raw_extract.json"
OUT_PATH = "questions.json"

TERMINAL_PUNCT = ("?", "?", ".", "。", "!", "!", "。")

TOPIC_HEADER_RE = re.compile(r"^(\d+)\s+(P[12])\s+(.+)$")
EVERGREEN_RE = re.compile(r"^万年老题\s+(.+)$")  # 万年老题 <name>
REGION_RE = re.compile(r"^[一-鿿]+、")  # e.g. 一、xxx


def load_lines():
    pages = json.load(open(RAW_PATH, encoding="utf-8"))
    lines = []
    for p in pages:
        by_y = {}
        order = []
        for span in p["spans"]:
            if span["size"] == 9.0:
                continue  # page-number footer
            key = round(span["y"], 1)
            if key not in by_y:
                by_y[key] = []
                order.append(key)
            by_y[key].append(span)
        for key in order:
            spans = sorted(by_y[key], key=lambda s: s["x"])
            text = " ".join(s["text"].strip() for s in spans if s["text"].strip())
            if not text:
                continue
            lines.append({"page": p["page"], "y": key, "size": spans[0]["size"], "text": text})
    return lines


def region_code(name):
    intl = "非大陆" in name  # 非大陆
    old = "老题" in name  # 老题
    return ("intl" if intl else "cn") + ("-old" if old else "-new")


def flush_question_buffer(buf, out_list):
    if buf:
        out_list.append(" ".join(buf).strip())
    buf.clear()


def parse():
    lines = load_lines()

    topics = []
    region_name = None
    part_type = None  # 'part1' or 'part23'
    topic = None
    stage = None  # 'desc' | 'points' | 'questions'
    q_buffer = []

    def close_topic():
        nonlocal topic
        if topic is not None:
            flush_question_buffer(q_buffer, topic["_current_list"])
            topics.append(topic)
        topic = None

    for line in lines:
        size = line["size"]
        text = line["text"]

        if size == 14.05 and REGION_RE.match(text):
            close_topic()
            region_name = text
            part_type = None
            continue

        if size == 12.0:
            if "Part 1" in text:
                close_topic()
                part_type = "part1"
            elif "Part 2" in text:
                close_topic()
                part_type = "part23"
            continue

        if size != 11.05:
            continue

        m = TOPIC_HEADER_RE.match(text)
        m2 = EVERGREEN_RE.match(text)
        if m or m2:
            if topic is None or region_name is not None:
                close_topic()
            ptag = m.group(2) if m else "P1"
            name = m.group(3) if m else m2.group(1)
            this_type = "part1" if ptag == "P1" else "part23"
            topic = {
                "region": region_name,
                "type": this_type,
                "title": name,
                "desc": [],
                "points": [],
                "questions": [],
                "p3_questions": [],
            }
            if this_type == "part1":
                stage = "questions"
                topic["_current_list"] = topic["questions"]
            else:
                stage = "desc"
                topic["_current_list"] = None
            q_buffer = []
            continue

        if topic is None:
            continue  # guide/TOC text before first real topic

        if text == "You should say:":
            topic["desc"] = [" ".join(topic["desc"]).strip()] if topic["desc"] else []
            topic["desc"] = topic["desc"][0] if topic["desc"] else ""
            stage = "points"
            continue

        if text == "P3":
            stage = "questions"
            topic["_current_list"] = topic["p3_questions"]
            q_buffer = []
            continue

        if text in ("待补充",):  # 待补充 placeholder, skip
            continue

        if stage == "desc":
            topic["desc"].append(text) if isinstance(topic["desc"], list) else topic.__setitem__("desc", [topic["desc"], text])
            continue

        if stage == "points":
            topic["points"].append(text)
            continue

        if stage == "questions":
            q_buffer.append(text)
            if text.endswith(TERMINAL_PUNCT):
                flush_question_buffer(q_buffer, topic["_current_list"])
            continue

    close_topic()

    # normalize desc field (could still be a list if "You should say:" never hit, e.g. malformed)
    for t in topics:
        if isinstance(t["desc"], list):
            t["desc"] = " ".join(t["desc"]).strip()
        t.pop("_current_list", None)

    # assign ids
    counters = {}
    out_topics = []
    for t in topics:
        rc = region_code(t["region"] or "")
        type_tag = "p1" if t["type"] == "part1" else "p23"
        key = (rc, type_tag)
        counters[key] = counters.get(key, 0) + 1
        seq = counters[key]
        topic_id = f"{rc}-{type_tag}-{seq:02d}"

        entry = {
            "id": topic_id,
            "region": t["region"],
            "type": t["type"],
            "title": t["title"],
        }
        if t["type"] == "part1":
            entry["questions"] = [
                {"id": f"{topic_id}-q{i+1}", "text": q}
                for i, q in enumerate(t["questions"])
            ]
        else:
            entry["cue"] = {
                "id": f"{topic_id}-cue",
                "topic": t["desc"],
                "points": t["points"],
            }
            entry["p3_questions"] = [
                {"id": f"{topic_id}-p3-{i+1}", "text": q}
                for i, q in enumerate(t["p3_questions"])
            ]
        out_topics.append(entry)

    regions = []
    seen = set()
    for t in out_topics:
        if t["region"] not in seen:
            seen.add(t["region"])
            regions.append(t["region"])

    result = {"regions": regions, "topics": out_topics}
    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=2)

    # summary
    print(f"Total topics: {len(out_topics)}")
    from collections import Counter
    c = Counter((t["region"], t["type"]) for t in out_topics)
    for (region, typ), n in c.items():
        print(f"  {region} / {typ}: {n}")
    total_p1_q = sum(len(t.get("questions", [])) for t in out_topics)
    total_p3_q = sum(len(t.get("p3_questions", [])) for t in out_topics)
    print(f"Total Part1 questions: {total_p1_q}")
    print(f"Total Part3 questions: {total_p3_q}")


if __name__ == "__main__":
    parse()
