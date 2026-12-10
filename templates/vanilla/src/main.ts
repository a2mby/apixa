import { api } from "./api";

const list = document.querySelector<HTMLUListElement>("#todos")!;
const form = document.querySelector<HTMLFormElement>("#new-todo")!;

async function render() {
  const todos = await api.todos.getAll();
  list.replaceChildren(
    ...todos.map((todo) => {
      const item = document.createElement("li");
      item.textContent = `${todo.done ? "✓" : "○"} ${todo.title}`;
      return item;
    }),
  );
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const title = String(new FormData(form).get("title") ?? "").trim();
  if (!title) return;
  await api.todos.create({ title, done: false });
  form.reset();
  await render();
});

void render();
