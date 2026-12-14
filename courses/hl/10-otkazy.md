---
id: hl-failures
number: 10
title: Отказы
summary: Таймауты и дедлайны, повторы, которые добивают систему, автомат-предохранитель (circuit breaker), переборки между зависимостями, деградация вместо падения и выкатка без ошибок. Босс — устойчивый клиент с предохранителем, повторами и устаревшим кэшем.
part: survive
---

В системе из многих частей что-то сломано всегда: сеть теряет пакеты, сосед-сервис тормозит, база перезапускается, платёжная система отвечает через раз. Надёжная система — не та, где ничего не ломается, а та, где поломка одной части не роняет остальные. Эта глава — про приёмы, которые не дают одной беде стать общей.

# Таймауты и дедлайны {#timeouts}

## Зачем это
Самая частая причина большого падения — не ошибка, а **ожидание**. Сервис-сосед не отказывает, а просто молчит. Каждый запрос к нему держит воркер, соединение, память. Через минуту все воркеры ждут, и сайт не отвечает никому, даже тем, кому сосед был не нужен.

## Как это устроено
Правило: **у каждого сетевого вызова есть таймаут**. Его забывают чаще всего: у библиотеки `requests` таймаута по умолчанию нет вовсе, у многих SDK он очень большой. В нашем проекте таймауты стоят: 20 секунд на SMTP (`EMAIL_OPTIONS` в `config/settings.py`), 15 секунд на запросы к Телеграму (`notifications/channels.py`), а любая задача Celery прерывается через 5 минут (`CELERY_TASK_TIME_LIMIT`).

Таймауты бывают двух видов: **на соединение** (connect timeout: сервер вообще не отвечает — обычно 1–3 секунды) и **на чтение** (read timeout: соединились, но ответ идёт слишком долго).

Как выбрать значение: посмотреть на перцентили задержки зависимости (p99 или p99.9) и взять с запасом. Таймаут меньше p99 — вы сами будете обрывать каждый сотый нормальный запрос. Таймаут «на всякий случай 60 секунд» — воркеры будут висеть минуту.

**Дедлайн** важнее отдельных таймаутов. Если маме нужен ответ за 2 секунды, то всей цепочке вызовов внутри запроса осталось 2 секунды. Каждый следующий вызов получает не свой фиксированный таймаут, а **остаток** времени до дедлайна. Иначе получится, что мама уже ушла, а сервер продолжает работать над её запросом. В gRPC дедлайн передаётся по цепочке сервисов автоматически; в HTTP его передают заголовком.

Таймауты по цепочке должны **уменьшаться** сверху вниз: если nginx ждёт 30 секунд, Django — 60, а база — без ограничения, то nginx отдаст ошибку, а запрос в базе будет работать дальше. В PostgreSQL для этого есть `statement_timeout`.

````exercise
id: deadline
type: code
title: Дедлайн на цепочку вызовов
prompt: |
  Запрос выполняет вызовы по очереди. Напишите `run(deadline, steps)`, где `steps` — список `(имя, длительность, свой_таймаут)`:

  - каждому шагу даём таймаут `min(свой_таймаут, deadline − уже_потрачено)`;
  - если выданный таймаут не больше нуля — время вышло, запрос падает на этом шаге, ничего не тратя;
  - если длительность шага больше выданного таймаута — шаг обрывается: тратится весь выданный таймаут, и запрос падает на этом шаге;
  - иначе тратится длительность шага, идём дальше.

  Верните `(успех, потрачено, имя_упавшего_шага_или_None)`.

  ```python
  run(2.0, [("db", 0.3, 1.0), ("pay", 1.2, 5.0), ("email", 0.1, 1.0)])   # (True, 1.6, None)
  run(2.0, [("db", 0.3, 1.0), ("pay", 1.9, 5.0), ("email", 0.1, 1.0)])   # (False, 2.0, "pay")
  ```
starter: |
  def run(deadline, steps):
      spent = 0.0
      for name, duration, own_timeout in steps:
          if duration > own_timeout:
              return False, spent + own_timeout, name
          spent += duration
      return True, spent, None
solution: |
  def run(deadline, steps):
      spent = 0.0
      for name, duration, own_timeout in steps:
          limit = min(own_timeout, deadline - spent)
          if limit <= 0:
              return False, spent, name
          if duration > limit:
              return False, spent + limit, name
          spent += duration
      return True, spent, None
check: |
  def close(a, b):
      return a[0] == b[0] and abs(a[1] - b[1]) < 1e-9 and a[2] == b[2]
  assert close(run(2.0, [("db", 0.3, 1.0), ("pay", 1.2, 5.0), ("email", 0.1, 1.0)]), (True, 1.6, None))
  r = run(2.0, [("db", 0.3, 1.0), ("pay", 1.9, 5.0), ("email", 0.1, 1.0)])
  assert close(r, (False, 2.0, "pay")), f"Платёжному шагу осталось 1,7 с из дедлайна, а не 5 с: {r}"
  assert close(run(2.0, [("db", 0.3, 0.2)]), (False, 0.2, "db")), "Свой таймаут меньше остатка — действует свой"
  assert close(run(1.0, [("a", 0.6, 5), ("b", 0.4, 5), ("c", 0.1, 5)]), (False, 1.0, "c")), "Время вышло ровно к шагу c: он падает, ничего не тратя"
  assert close(run(5.0, []), (True, 0.0, None))
hints:
  - "Выданный таймаут: `limit = min(own_timeout, deadline - spent)`."
  - "Если `limit <= 0` — `return False, spent, name`; если `duration > limit` — `return False, spent + limit, name`."
explain: |
  Без дедлайна платёжный шаг ждал бы свои 5 секунд, и запрос длился бы 5,3 секунды при том, что мама ушла через две. С дедлайном запрос гарантированно заканчивается за 2 секунды: успехом или понятной ошибкой. В Django дедлайн удобно положить в объект запроса в начале обработки и при каждом внешнем вызове передавать `timeout=deadline - time.monotonic()`.
````

## Итог
- У каждого сетевого вызова есть таймаут: на соединение и на чтение.
- Значение выбирают по p99–p99.9 зависимости, с запасом.
- Дедлайн запроса делится на цепочку: каждый вызов получает остаток времени.
- Таймауты уменьшаются сверху вниз, в базе — `statement_timeout`.

# Повторы, которые добивают {#retry-storm}

## Зачем это
Повтор помогает при случайном сбое: пакет потерялся, сервер перезапускался. Но когда зависимость перегружена, повторы увеличивают нагрузку на неё именно тогда, когда она не справляется. А если повторяет каждый уровень системы, нагрузка умножается.

## Как это устроено
**Умножение повторов**: сайт делает до 3 попыток к API, API — до 3 попыток к платёжному шлюзу, шлюз — до 3 попыток к банку. При полном отказе банка один клик мамы превращается в 3 × 3 × 3 = 27 запросов к банку. Тысяча мам — 27 тысяч запросов к системе, которая и так лежит.

Правила:

- **повторять на одном уровне** — обычно ближайшем к сбою; остальные уровни не повторяют;
- **повторять только идемпотентное**: чтение, или запись с ключом идемпотентности;
- **экспонента и разброс** (глава про асинхронную обработку);
- **бюджет повторов**: повторы — не больше, например, 10 % от запросов. Когда сбоев много, бюджет кончается, и повторы прекращаются сами. Так делают gRPC и Envoy;
- **уважать `Retry-After`** и ответы 429/503: сервер прямо просит подождать.

```exercise
id: storm
type: number
title: Один клик — сколько запросов
prompt: Три уровня системы, каждый делает до 4 попыток (первая и три повтора) к следующему уровню. Нижний уровень полностью недоступен. Сколько запросов к нему породит один запрос пользователя?
answer: 64
tolerance: 0
unit: запроса
verify: |
  print(4 ** 3)
explain: |
  4 × 4 × 4 = 64. При двух повторах на каждом уровне (по 3 попытки) было бы 27, при одном уровне с повторами — 4. Поэтому повторы оставляют на одном уровне, а остальные уровни при неудаче сразу возвращают ошибку наверх.
```

````exercise
id: amplification
type: code
title: Сколько на самом деле
prompt: |
  Уровни системы перечислены сверху вниз: `attempts[i]` — сколько попыток уровень `i` делает к следующему. Последний уровень обращается к базе, и каждое обращение независимо неудачно с вероятностью `p`. Уровень прекращает попытки после первого успеха.

  Напишите `amplification(attempts, p)` → `(ожидаемое число обращений к базе на один запрос пользователя, вероятность успеха запроса)`.

  Считайте снизу вверх. Пусть вызов следующего уровня в среднем даёт `calls` обращений к базе и успешен с вероятностью `ok`. Для самой базы `calls = 1`, `ok = 1 − p`. Уровень с `a` попытками:

  - делает в среднем `1 + f + f² + … + f^(a−1)` попыток, где `f = 1 − ok`;
  - значит, обращений к базе — это число попыток, умноженное на `calls`;
  - успешен с вероятностью `1 − f^a`.

  ```python
  amplification([3, 3, 3], 1)      # (27, 0): всё лежит
  amplification([3, 3, 3], 0)      # (1, 1): всё работает
  amplification([3], 0.5)          # (1.75, 0.875)
  ```
starter: |
  def amplification(attempts, p):
      calls, ok = 1.0, 1 - p
      ...
      return calls, ok
solution: |
  def amplification(attempts, p):
      calls, ok = 1.0, 1 - p
      for a in reversed(attempts):
          f = 1 - ok
          tries = sum(f ** i for i in range(a))
          calls, ok = tries * calls, 1 - f ** a
      return calls, ok
check: |
  import random

  def near(x, y):
      return abs(x - y) < 1e-9

  c, s = amplification([3, 3, 3], 1)
  assert near(c, 27) and near(s, 0)
  c, s = amplification([3, 3, 3], 0)
  assert near(c, 1) and near(s, 1)
  c, s = amplification([3], 0.5)
  assert near(c, 1.75) and near(s, 0.875)
  assert amplification([], 0.3) == (1.0, 0.7)

  def monte_carlo(attempts, p, n=40_000):
      rnd = random.Random(1)
      total = 0
      def call(level):
          nonlocal total
          if level == len(attempts):
              total += 1
              return rnd.random() >= p
          return any(call(level + 1) for _ in range(attempts[level]))
      wins = sum(call(0) for _ in range(n))
      return total / n, wins / n

  c, s = amplification([2, 3], 0.8)
  mc, ms = monte_carlo([2, 3], 0.8)
  assert abs(c - mc) < 0.08 and abs(s - ms) < 0.02, f"Формула {c:.3f}, {s:.3f}; моделирование {mc:.3f}, {ms:.3f}"
  for p in (0.1, 0.5, 0.9, 0.99):
      c, s = amplification([3, 3, 3], p)
      print(f"p = {p}: обращений к базе {c:.2f}, успех {s:.4f}")
hints:
  - "Идите по `reversed(attempts)`: сначала уровень, ближайший к базе."
  - "На каждом шаге: `f = 1 - ok`, `tries = sum(f ** i for i in range(a))`, затем одновременно `calls, ok = tries * calls, 1 - f ** a`."
explain: |
  Посмотрите на напечатанное: при 10 % сбоев повторы почти ничего не стоят — 1,1 обращения на запрос, а успех почти стопроцентный. При 50 % — уже вдвое больше нагрузки, при 90 % — больше 9 обращений вместо одного, при 99 % — почти 24, и успех всё равно падает до четверти. То есть повторы бесплатны, когда сбои редкие, и умножают нагрузку как раз тогда, когда база и так тонет. Бюджет повторов отрезает эту часть кривой.
````

## Итог
- Повторы на каждом уровне перемножаются: три уровня по три попытки — 27 запросов.
- Повторяют на одном уровне, только идемпотентное, с экспонентой и разбросом.
- Бюджет повторов выключает их, когда сбоев много.

# Предохранитель {#breaker}

## Зачем это
Если платёжная система лежит, нет смысла каждую секунду ждать от неё таймаута: мы тратим время мамы, воркеры и добиваем систему, которая пытается подняться. Лучше на время перестать звать её совсем и сразу отвечать «оплата временно недоступна». Это делает **автомат-предохранитель** (circuit breaker), названный по аналогии с электрическим.

## Как это устроено
У предохранителя три состояния:

- **закрыт** (closed): вызовы идут как обычно, предохранитель считает ошибки подряд;
- **открыт** (open): после `threshold` ошибок подряд вызовы не делаются вовсе, сразу ошибка или запасной ответ. Так длится `cooldown` секунд;
- **полуоткрыт** (half-open): время вышло, пропускаем один пробный вызов. Успех — закрываемся, ошибка — снова открыты на `cooldown`.

```viz
widget: fsm
title: Состояния предохранителя
states:
  - {id: closed, x: 110, y: 110, label: закрыт, accept: true}
  - {id: open, x: 430, y: 110, label: открыт}
  - {id: half, x: 270, y: 250, label: полуоткрыт}
start: closed
transitions:
  - {from: closed, to: closed, on: s}
  - {from: closed, to: closed, on: f}
  - {from: closed, to: open, on: o, label: "o: порог"}
  - {from: open, to: half, on: t, label: "t: время"}
  - {from: half, to: closed, on: s, label: "s"}
  - {from: half, to: open, on: f, label: "f"}
input: ffotftsf
inputs: [ffotftsf, fots, fotf, fos]
width: 560
height: 320
accepted: "предохранитель закрыт, вызовы идут"
rejected: "вызовы сейчас не идут"
```

Буквы: `s` — успешный вызов, `f` — ошибка, `o` — ошибок подряд набралось `threshold` (порог), `t` — прошло время `cooldown`. Попробуйте строку `fos`: в открытом состоянии успеха не бывает — вызовов просто нет.

Предохранитель ставят на каждую внешнюю зависимость отдельно. В Python есть готовые библиотеки (`pybreaker`, `purgatory`), в мире Java — Resilience4j, в сервисной сетке (Envoy, Istio) — «outlier detection», который на время выкидывает больной экземпляр из балансировки.

````exercise
id: circuit-breaker
type: code
title: Автомат-предохранитель
prompt: |
  Напишите класс `CircuitBreaker(threshold=5, cooldown=10.0)` с полями `state` (`"closed"`, `"open"`, `"half_open"`), `failures`, `open_until`:

  - `allow(now)` — можно ли делать вызов. В `closed` — да. В `open`: если `now >= open_until`, перейти в `half_open` и ответить «да» (это пробный вызов), иначе «нет». В `half_open` — «нет»: пробный вызов уже идёт.
  - `record(ok, now)` — результат вызова. Успех: `closed`, `failures = 0`. Ошибка в `half_open` — открыться. Ошибка в `closed` — `failures += 1`, и если их стало `threshold` — открыться.
  - открыться: `state = "open"`, `open_until = now + cooldown`, `failures = 0`.
starter: |
  class CircuitBreaker:
      def __init__(self, threshold=5, cooldown=10.0):
          self.threshold = threshold
          self.cooldown = cooldown
          self.state = "closed"
          self.failures = 0
          self.open_until = 0.0

      def allow(self, now):
          return True

      def record(self, ok, now):
          ...
solution: |
  class CircuitBreaker:
      def __init__(self, threshold=5, cooldown=10.0):
          self.threshold = threshold
          self.cooldown = cooldown
          self.state = "closed"
          self.failures = 0
          self.open_until = 0.0

      def allow(self, now):
          if self.state == "open":
              if now >= self.open_until:
                  self.state = "half_open"
                  return True
              return False
          return self.state == "closed"

      def record(self, ok, now):
          if ok:
              self.state = "closed"
              self.failures = 0
              return
          if self.state == "half_open":
              self._open(now)
              return
          self.failures += 1
          if self.failures >= self.threshold:
              self._open(now)

      def _open(self, now):
          self.state = "open"
          self.open_until = now + self.cooldown
          self.failures = 0
check: |
  b = CircuitBreaker(threshold=3, cooldown=10)
  for t in range(2):
      assert b.allow(t)
      b.record(False, t)
  assert b.state == "closed" and b.failures == 2
  assert b.allow(2)
  b.record(True, 2)
  assert b.failures == 0, "Успех сбрасывает счётчик ошибок подряд"
  for t in range(3, 6):
      assert b.allow(t)
      b.record(False, t)
  assert b.state == "open" and b.open_until == 15, f"Третья ошибка подряд в t=5: открыт до 15, а сейчас {b.state}, {b.open_until}"
  assert not b.allow(14.9), "Пока открыт — вызовов нет"
  assert b.allow(15) and b.state == "half_open", "В 15 — пробный вызов"
  assert not b.allow(15.1), "Пока пробный вызов идёт, других не пускаем"
  b.record(False, 16)
  assert b.state == "open" and b.open_until == 26, "Пробный вызов не удался: снова открыт на cooldown"
  assert b.allow(26)
  b.record(True, 26.5)
  assert b.state == "closed" and b.allow(27), "Пробный вызов удался: закрыт"

  calls = 0
  b = CircuitBreaker(threshold=5, cooldown=10)
  for t in range(300):
      if b.allow(t):
          calls += 1
          b.record(not (100 <= t < 200), t)
  print("вызовов за 300 секунд, из них 100 секунд зависимость лежала:", calls)
  assert calls <= 215, "Во время отказа вызовов должно быть мало"
hints:
  - "`allow`: в `open` сравните `now` с `open_until`; если время вышло — `self.state = \"half_open\"` и `return True`. В `half_open` верните `False`."
  - "`record`: при успехе — закрыться и обнулить счётчик; при ошибке в `half_open` — открыться сразу; в `closed` — считать ошибки подряд."
explain: |
  За 100 секунд отказа предохранитель сделал 5 вызовов, чтобы понять, что всё плохо, и потом по одному пробному раз в 10 секунд — 14 вместо 100. Мама при этом сразу получает понятный ответ вместо ожидания таймаута, а платёжная система — передышку. Не позже чем через 10 секунд после восстановления пробный вызов проходит, и всё работает как раньше.
````

## Итог
- Предохранитель: закрыт → после серии ошибок открыт → через `cooldown` пробный вызов.
- В открытом состоянии вызовов нет совсем: быстрый отказ и передышка для зависимости.
- Ставится на каждую зависимость отдельно.

# Переборки {#bulkheads}

## Зачем это
У корабля корпус разделён переборками: пробоина затопит один отсек, а не весь корабль. В сервисе общий ресурс — воркеры и соединения. Если медленная зависимость может занять их все, она утопит и те страницы, которым она не нужна.

## Как это устроено
По закону Литтла (глава про перцентили) зависшая зависимость занимает `поток × таймаут` воркеров. 20 запросов в секунду к сервису, который молчит до 10-секундного таймаута, — это 200 занятых воркеров. Если их всего 30, сайт лежит целиком.

**Переборка** (bulkhead) — отдельный лимит одновременных вызовов на каждую зависимость: не больше 5 одновременных запросов к рекомендациям, не больше 10 к платёжной системе. Когда лимит занят, новый вызов сразу получает отказ (и запасной ответ), а не ждёт. Реализуют семафором, отдельным пулом потоков или соединений, отдельной очередью Celery с отдельными воркерами (как в главе про очереди: срочные задачи отдельно).

Та же мысль на уровне системы: отдельные экземпляры для API и для админки, отдельная база для аналитики, отдельный Redis для кэша и для очереди. В нашем проекте кэш и очередь Celery живут в одном Redis, только в разных базах (0 и 1) — это **не** переборка: память и процессор у них общие.

```exercise
id: bulkhead-little
type: number
title: Сколько воркеров съест зависание
prompt: Блок «Похожие игры» запрашивает сервис рекомендаций 20 раз в секунду. Сервис завис и не отвечает, таймаут вызова — 10 секунд. Сколько воркеров одновременно будут ждать рекомендаций, если воркеров хватит?
answer: 200
tolerance: 0
unit: воркеров
verify: |
  print(20 * 10)
explain: |
  Закон Литтла: в системе `λ × W` = 20 × 10 = 200 запросов. Если воркеров 30, все 30 будут ждать рекомендаций, и главная страница, каталог игр и вход перестанут отвечать, хотя рекомендации им не нужны. Переборка на 5 одновременных вызовов оставляет 25 воркеров остальному сайту, а таймаут в 300 мс вместо 10 секунд уменьшает занятых в 33 раза.
```

```exercise
id: bulkhead-quiz
type: quiz
title: Что спасёт сайт
prompt: Сервис рекомендаций завис. Что лучше всего защитит остальной сайт?
options:
  - Увеличить число воркеров вдвое
  - Таймаут на вызов рекомендаций в 300 мс, переборка на несколько одновременных вызовов и пустой блок «Похожие игры» при отказе
  - Повторять запрос к рекомендациям до трёх раз
  - Перезапускать Django каждые 10 минут
answer: 1
explain: |
  Таймаут ограничивает, сколько держит каждый вызов, переборка — сколько вызовов висят одновременно, а запасной ответ (пустой блок) делает отказ невидимым для мамы. Удвоение воркеров только отодвигает момент, когда они все повиснут; повторы утроят нагрузку на больной сервис.
```

## Итог
- Зависшая зависимость занимает `поток × таймаут` воркеров.
- Переборка ограничивает одновременные вызовы к каждой зависимости.
- Общий ресурс (Redis на кэш и очередь) — общая точка отказа.

# Деградация вместо падения {#degradation}

## Зачем это
Мама открыла страницу игры. Если рекомендации не загрузились, страница всё равно нужна. Если не работает Телеграм, напоминание можно отправить письмом. Хорошая система при отказе части теряет **часть функций**, а не всю страницу.

## Как это устроено
Приёмы:

- **запасной ответ**: пустой блок, значения по умолчанию, популярное вместо персонального;
- **устаревшие данные**: отдать из кэша то, что было минуту назад (stale-if-error), — лучше, чем ошибка;
- **другой канал**: в нашем проекте, если Телеграм не доставил уведомление, оно уходит письмом (`_telegram_failed` в `notifications/service.py`);
- **рубильник** (kill switch, флаг функции): выключить тяжёлую второстепенную функцию одной настройкой, без выкатки;
- **статическая страница**: при полном отказе бэкенда CDN или nginx отдаёт заранее сохранённую страницу «скоро вернёмся» вместо 502.

Заранее для каждой зависимости отвечают на вопрос: «что видит мама, если это не работает?». Ответ «страница с ошибкой» допустим только для того, без чего страница не имеет смысла.

**Выкатка — тоже отказ**, который случается каждый день. Чтобы она проходила без ошибок:

- при остановке процесс получает `SIGTERM`: перестаёт принимать новые запросы, дорабатывает текущие и только потом выходит (gunicorn — `graceful_timeout`, Celery — «тёплая» остановка ждёт задачи);
- Docker ждёт после `SIGTERM` 10 секунд, потом убивает (`stop_grace_period`) — время должно быть больше самого долгого запроса;
- балансировщик убирает экземпляр из ротации **до** остановки (проверка готовности начинает отвечать «не готов»);
- миграции базы совместимы со старым и новым кодом одновременно: сначала добавить колонку, потом выкатить код, потом удалить старое.

````exercise
id: chaos-lab
type: lab
title: Выключить Redis и посмотреть
prompt: |
  Небольшой эксперимент по хаос-инженерии на своём компьютере. Запустите проект, затем остановите Redis:

  ```powershell
  docker compose stop redis
  ```

  Откройте сайт `http://localhost:3000` и попробуйте: каталог игр, страницу игры, вход по паролю, запрос кода на почту. Запишите, что работает, а что нет. Посмотрите журнал:

  ```powershell
  docker compose logs --tail 40 backend
  docker compose logs --tail 20 celery
  ```

  Верните Redis:

  ```powershell
  docker compose start redis
  ```
explain: |
  Redis в нашем проекте — это две зависимости сразу: кэш Django (счётчики неудачных входов) и очередь Celery. Страницы, которые читают только базу, должны работать. Вход по паролю, скорее всего, ответит ошибкой: проверка лимита читает счётчик из кэша, а встроенный кэш Django при недоступном Redis бросает исключение. Запрос кода интереснее: код сохранится в базе, а постановка задачи после фиксации транзакции упадёт — это щель из главы про асинхронную обработку. Воркер Celery в журнале будет пытаться переподключиться и сам вернётся к работе, когда Redis поднимется.

  Такие эксперименты и есть способ найти, где система падает целиком вместо того, чтобы деградировать. Вопросы к себе: должен ли вход ломаться, если лимит недоступен? Что увидит мама, запросившая код в эту минуту?
````

```exercise
id: degrade-quiz
type: quiz
title: Что можно отключить
prompt: Вечером нагрузка выросла втрое, база на пределе. Что разумнее всего отключить рубильником в первую очередь?
options:
  - Оплату
  - Вход по коду
  - Блок «Похожие игры» с тяжёлым запросом и счётчик просмотров
  - Страницу игры
answer: 2
explain: |
  Второстепенное и тяжёлое отключают первым: мама его почти не заметит, а база получит запас. Оплата, вход и сама игра — то, ради чего мама пришла; их защищают до последнего. Список «что выключаем при перегрузке» лучше составить заранее, а не во время пожара.
```

## Итог
- При отказе части система теряет функцию, а не страницу: запасной ответ, устаревшие данные, другой канал.
- Рубильник выключает второстепенное без выкатки.
- Выкатка без ошибок: `SIGTERM` и доработка запросов, вывод из балансировки, совместимые миграции.

# Босс главы: устойчивый клиент {#boss}

Соберём клиент к внешнему сервису: предохранитель из урока, повторы и устаревший кэш на случай отказа.

````exercise
id: boss
type: code
boss: true
title: Клиент, который переживает отказ
prompt: |
  `CircuitBreaker` уже готов (как в уроке). Напишите класс `ResilientClient(fetch, threshold=5, cooldown=10.0, retries=2, stale_for=300.0)` с полями `breaker`, `cache` (ключ → `(значение, когда_получено)`), `calls` (сколько раз вызывали `fetch`) и методом `get(key, now)` → `(значение, источник)`:

  1. Делайте до `1 + retries` попыток. Перед каждой спрашивайте `breaker.allow(now)`; «нет» — прекратить попытки.
  2. Попытка: `calls += 1`, `fetch(key, now)`. Исключение — `breaker.record(False, now)` и следующая попытка. Успех — `breaker.record(True, now)`, положить в `cache` и вернуть `(значение, "fresh")`.
  3. Если свежего значения не получили: есть в `cache` и `now − когда_получено <= stale_for` — вернуть `(значение, "stale")`, иначе `(None, "none")`.
starter: |
  class CircuitBreaker:
      def __init__(self, threshold=5, cooldown=10.0):
          self.threshold, self.cooldown = threshold, cooldown
          self.state, self.failures, self.open_until = "closed", 0, 0.0

      def allow(self, now):
          if self.state == "open":
              if now >= self.open_until:
                  self.state = "half_open"
                  return True
              return False
          return self.state == "closed"

      def record(self, ok, now):
          if ok:
              self.state, self.failures = "closed", 0
          elif self.state == "half_open":
              self.state, self.open_until, self.failures = "open", now + self.cooldown, 0
          else:
              self.failures += 1
              if self.failures >= self.threshold:
                  self.state, self.open_until, self.failures = "open", now + self.cooldown, 0


  class ResilientClient:
      def __init__(self, fetch, threshold=5, cooldown=10.0, retries=2, stale_for=300.0):
          self.fetch = fetch
          self.breaker = CircuitBreaker(threshold, cooldown)
          self.retries = retries
          self.stale_for = stale_for
          self.cache = {}
          self.calls = 0

      def get(self, key, now):
          self.calls += 1
          return self.fetch(key, now), "fresh"
solution: |
  class CircuitBreaker:
      def __init__(self, threshold=5, cooldown=10.0):
          self.threshold, self.cooldown = threshold, cooldown
          self.state, self.failures, self.open_until = "closed", 0, 0.0

      def allow(self, now):
          if self.state == "open":
              if now >= self.open_until:
                  self.state = "half_open"
                  return True
              return False
          return self.state == "closed"

      def record(self, ok, now):
          if ok:
              self.state, self.failures = "closed", 0
          elif self.state == "half_open":
              self.state, self.open_until, self.failures = "open", now + self.cooldown, 0
          else:
              self.failures += 1
              if self.failures >= self.threshold:
                  self.state, self.open_until, self.failures = "open", now + self.cooldown, 0


  class ResilientClient:
      def __init__(self, fetch, threshold=5, cooldown=10.0, retries=2, stale_for=300.0):
          self.fetch = fetch
          self.breaker = CircuitBreaker(threshold, cooldown)
          self.retries = retries
          self.stale_for = stale_for
          self.cache = {}
          self.calls = 0

      def get(self, key, now):
          for _ in range(1 + self.retries):
              if not self.breaker.allow(now):
                  break
              self.calls += 1
              try:
                  value = self.fetch(key, now)
              except Exception:
                  self.breaker.record(False, now)
                  continue
              self.breaker.record(True, now)
              self.cache[key] = (value, now)
              return value, "fresh"
          if key in self.cache:
              value, at = self.cache[key]
              if now - at <= self.stale_for:
                  return value, "stale"
          return None, "none"
check: |
  import random
  from collections import Counter

  def make_dep(down):
      def fetch(key, now):
          for a, b in down:
              if a <= now < b:
                  raise ConnectionError("сервис недоступен")
          return f"{key}@{now}"
      return fetch

  c = ResilientClient(make_dep([]))
  assert c.get("g", 0) == ("g@0", "fresh") and c.calls == 1

  c = ResilientClient(make_dep([(0, 1000)]))
  assert c.get("g", 0) == (None, "none") and c.calls == 3, f"Три попытки при отказе, сделано {c.calls}"
  assert c.get("g", 1) == (None, "none") and c.calls == 5, "Пятая ошибка подряд открывает предохранитель — дальше не пытаемся"
  assert c.get("g", 2) == (None, "none") and c.calls == 5, "Предохранитель открыт: fetch не вызываем"

  c = ResilientClient(make_dep([(10, 1000)]))
  c.get("g", 0)
  assert c.get("g", 10) == ("g@0", "stale"), "При отказе — значение из кэша"
  assert c.get("g", 300) == ("g@0", "stale")
  assert c.get("g", 301) == (None, "none"), "Старше stale_for — уже не отдаём"

  c = ResilientClient(make_dep([(100, 200)]))
  res = [(t, c.get(f"game:{t % 7}", t)) for t in range(300)]
  during = Counter(src for t, (v, src) in res if 100 <= t < 200)
  assert during == Counter({"stale": 100}), f"Во время отказа всё должно отдаваться из кэша: {during}"
  outage_calls = c.calls - 100 - sum(1 for t, (v, src) in res if t >= 200 and src == "fresh")
  assert outage_calls <= 15, f"Во время отказа к сервису обратились {outage_calls} раз"
  first_fresh = min(t for t, (v, src) in res if t >= 200 and src == "fresh")
  assert first_fresh <= 210, "После восстановления — свежие данные не позже чем через cooldown"

  def reference(fetch, plan):
      st = {"state": "closed", "failures": 0, "until": 0.0}
      cache, out, calls = {}, [], 0
      def allow(now):
          if st["state"] == "open":
              if now >= st["until"]:
                  st["state"] = "half_open"
                  return True
              return False
          return st["state"] == "closed"
      def record(ok, now):
          if ok:
              st["state"], st["failures"] = "closed", 0
          elif st["state"] == "half_open":
              st["state"], st["until"], st["failures"] = "open", now + 10.0, 0
          else:
              st["failures"] += 1
              if st["failures"] >= 5:
                  st["state"], st["until"], st["failures"] = "open", now + 10.0, 0
      for key, now in plan:
          result = None
          for _ in range(3):
              if not allow(now):
                  break
              calls += 1
              try:
                  v = fetch(key, now)
              except Exception:
                  record(False, now)
                  continue
              record(True, now)
              cache[key] = (v, now)
              result = (v, "fresh")
              break
          if result is None:
              result = (cache[key][0], "stale") if key in cache and now - cache[key][1] <= 300.0 else (None, "none")
          out.append(result)
      return out, calls

  rnd = random.Random(4)
  for trial in range(5):
      down = sorted((a, a + rnd.uniform(5, 120)) for a in (rnd.uniform(0, 2000) for _ in range(6)))
      flaky_seed = rnd.random()
      def fetch(key, now, down=down, s=flaky_seed):
          if random.Random(f"{key}/{now}/{s}").random() < 0.05:
              raise TimeoutError("случайный сбой")
          return make_dep(down)(key, now)
      plan, now = [], 0.0
      for _ in range(1500):
          now += rnd.choice([0, 0.5, 1, 2, 3])
          plan.append((f"game:{rnd.randint(0, 30)}", now))
      want, want_calls = reference(fetch, plan)
      c = ResilientClient(fetch)
      got = [c.get(k, t) for k, t in plan]
      for i, (a, b) in enumerate(zip(got, want)):
          assert a == b, f"Запрос {i} {plan[i]}: получено {a}, ожидалось {b}"
      assert c.calls == want_calls
  print("пять случайных историй отказов совпали с эталоном")
hints:
  - "Цикл `for _ in range(1 + self.retries)`: в начале `if not self.breaker.allow(now): break`."
  - "Вызов `fetch` в `try/except Exception`: в `except` — `record(False, now)` и `continue`; после успешного вызова — `record(True, now)`, запись в кэш и `return value, \"fresh\"`."
  - "После цикла: если ключ в кэше и `now - at <= self.stale_for` — `(value, \"stale\")`, иначе `(None, \"none\")`."
explain: |
  За 100 секунд отказа клиент обратился к сервису 14 раз вместо 300 (три попытки на каждый из ста запросов), мама ни разу не увидела ошибку — ей отдавались данные, полученные до отказа, — а через 10 секунд после восстановления всё снова свежее. Это и есть сочетание из главы: таймаут ограничивает каждую попытку, повторы спасают от случайных сбоев, предохранитель — от затяжных, а кэш превращает отказ в деградацию.

  Чего здесь нет, но что нужно в настоящем клиенте: метрики состояния предохранителя (сколько раз открывался), журнал при открытии, разные политики для разных ошибок (ответ 400 — не повод открывать предохранитель, ошибка в данных не лечится ожиданием).
````
