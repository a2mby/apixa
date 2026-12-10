"use client";

import { useResource } from "apixa/react";
import { useState, type FormEvent } from "react";
import { api } from "../lib/api";

export function Todos() {
  const todos = useResource(api.todos, { queryKey: ["todos"] });
  const [title, setTitle] = useState("");

  async function add(event: FormEvent) {
    event.preventDefault();
    if (!title.trim()) return;
    await todos.create({ title: title.trim(), done: false });
    setTitle("");
  }

  if (todos.isPending) return <p>Loading…</p>;
  if (todos.isError) return <p role="alert">{todos.error.message}</p>;

  return (
    <section>
      <form onSubmit={add}>
        <input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="What needs doing?"
        />
        <button type="submit" disabled={todos.create.isPending}>
          Add
        </button>
      </form>
      <ul>
        {todos.data.map((todo) => (
          <li key={todo.id}>
            {todo.done ? "✓" : "○"} {todo.title}
          </li>
        ))}
      </ul>
    </section>
  );
}
