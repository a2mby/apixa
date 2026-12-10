import { Component, inject, type OnInit } from "@angular/core";
import { TodosService } from "./todos.service";

@Component({
  selector: "app-root",
  template: `
    <main>
      <h1>Todos</h1>
      <form (submit)="add($event, title)">
        <input #title placeholder="What needs doing?" required />
        <button type="submit">Add</button>
      </form>
      @if (todos.loading()) {
        <p>Loading…</p>
      } @else if (todos.error()) {
        <p role="alert">{{ todos.error() }}</p>
      } @else {
        <ul>
          @for (todo of todos.todos(); track todo.id) {
            <li>{{ todo.done ? "✓" : "○" }} {{ todo.title }}</li>
          }
        </ul>
      }
    </main>
  `,
})
export class AppComponent implements OnInit {
  protected readonly todos = inject(TodosService);

  ngOnInit(): void {
    void this.todos.load();
  }

  protected async add(event: Event, input: HTMLInputElement): Promise<void> {
    event.preventDefault();
    const title = input.value.trim();
    if (!title) return;
    await this.todos.add(title);
    input.value = "";
  }
}
