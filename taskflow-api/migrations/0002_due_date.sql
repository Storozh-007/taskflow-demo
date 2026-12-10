-- Migration number: 0002 	 Додаткове завдання: дедлайн завдання (dueDate, формат YYYY-MM-DD)
ALTER TABLE tasks ADD COLUMN dueDate TEXT
  CHECK(dueDate IS NULL OR dueDate GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]');

CREATE INDEX idx_tasks_due_date ON tasks(dueDate);
