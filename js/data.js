export async function loadQuestions() {
  const res = await fetch("questions.json");
  return res.json();
}

// Flatten topics into individually-practiceable items.
export function buildItems(data) {
  const items = [];
  for (const t of data.topics) {
    if (t.type === "part1") {
      for (const q of t.questions) {
        items.push({
          id: q.id,
          region: t.region,
          topicId: t.id,
          topicTitle: t.title,
          kind: "part1",
          prompt: q.text,
          points: null,
          context: null,
        });
      }
    } else {
      items.push({
        id: t.cue.id,
        region: t.region,
        topicId: t.id,
        topicTitle: t.title,
        kind: "part2",
        prompt: t.cue.topic,
        points: t.cue.points,
        context: null,
      });
      for (const q of t.p3_questions) {
        items.push({
          id: q.id,
          region: t.region,
          topicId: t.id,
          topicTitle: t.title,
          kind: "part3",
          prompt: q.text,
          points: null,
          context: t.cue.topic,
        });
      }
    }
  }
  return items;
}
