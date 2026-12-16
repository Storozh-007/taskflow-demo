-- Migration number: 0004 	 Дод. 2: обмеження частоти невдалих спроб входу
-- Ключ = SHA-256(email + IP): блокується конкретна пара «акаунт + джерело»,
-- тому зловмисник з іншої адреси не може заблокувати вхід справжньому власнику.
CREATE TABLE login_attempts (
  key_hash TEXT PRIMARY KEY,
  failures INTEGER NOT NULL DEFAULT 0,
  window_start INTEGER NOT NULL,
  locked_until INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX idx_login_attempts_window ON login_attempts(window_start);
