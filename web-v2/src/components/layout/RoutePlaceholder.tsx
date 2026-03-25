import { Panel } from "@/components/ui/Panel";
import styles from "@/components/layout/RoutePlaceholder.module.css";

interface RoutePlaceholderProps {
  eyebrow: string;
  title: string;
  description: string;
  todos: string[];
}

export function RoutePlaceholder({
  eyebrow,
  title,
  description,
  todos,
}: RoutePlaceholderProps) {
  return (
    <main className={styles.page}>
      <Panel className={styles.panel}>
        <span className={styles.eyebrow}>{eyebrow}</span>
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.description}>{description}</p>
        <div className={styles.todoBlock}>
          <h2 className={styles.todoTitle}>Next responsibilities</h2>
          <ul className={styles.todoList}>
            {todos.map((todo) => (
              <li key={todo}>{todo}</li>
            ))}
          </ul>
        </div>
      </Panel>
    </main>
  );
}
