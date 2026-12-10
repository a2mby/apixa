import { Injectable, signal } from "@angular/core";
import { api, type Todo } from "./api";

/**
 * Apixa methods return native Promises, so Angular needs no adapter: wrap the calls in a service
 * and expose the results as signals. (Use `from(promise)` if you prefer RxJS.)
 */
@Injectable({ providedIn: "root" })
export class TodosService {
  readonly todos = signal<Todo[]>([]);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);

  async load(): Promise<void> {
    this.loading.set(true);
    try {
      this.todos.set(await api.todos.getAll());
      this.error.set(null);
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : String(error));
    } finally {
      this.loading.set(false);
    }
  }

  async add(title: string): Promise<void> {
    await api.todos.create({ title, done: false });
    await this.load();
  }
}
