---
id: hl-async
number: 8
title: Асинхронная обработка
summary: Зачем уносить работу из запроса в очередь, гарантии доставки и подтверждения, идемпотентность и монотонные статусы, повторы с экспонентой и разбросом, очередь «мёртвых» сообщений, outbox, журнал событий в духе Kafka. Босс — очередь задач с повторами, отбрасыванием дублей и DLQ.
part: build
---

Пользователь не должен ждать, пока сервер отправит письмо, пересчитает программу или сходит в платёжную систему. Такую работу кладут в очередь, и её делают фоновые воркеры: в нашем проекте это Celery с очередью в Redis. Очередь сглаживает пики и отделяет медленные части системы от быстрых. Но вместе с ней приходят новые вопросы: что, если задача выполнится дважды? А если не выполнится вовсе?

# Зачем откладывать работу {#why}

## Зачем это
Запрос «пришлите код для входа» должен отвечать за десятки миллисекунд. Почтовый сервер отвечает за секунду, иногда за десять, иногда не отвечает. Если ждать его внутри запроса, мама смотрит на крутящееся колесо, а воркер Django занят и не обслуживает других.

## Как это устроено
Синхронно делаем только то, без чего нельзя ответить: проверить данные, записать в базу. Всё остальное — в очередь:

- письма, сообщения в Телеграм, уведомления;
- тяжёлые вычисления: отчёты, пересчёт программы, обработка видео;
- обращения к внешним сервисам, которые могут тормозить;
- работа, которую можно делать пачками и не срочно.

Очередь работает как **буфер**: в 9:00 тридцать тысяч напоминаний попадают в неё за секунды, а воркеры разбирают их с той скоростью, которую выдерживает почта. Сайт при этом не замечает пика.

```viz
widget: sequence
title: Код для входа через очередь
actors: [Мама, Django, База, Redis, Celery, Почта]
steps:
  - {from: Мама, to: Django, label: "POST: пришлите код", note: "Мама ввела почту."}
  - {from: Django, to: База, label: "INSERT код, COMMIT", note: "Код сохранён в базе."}
  - {from: Django, to: Redis, label: "задача send_code_email", note: "После фиксации транзакции (transaction.on_commit) задача кладётся в очередь."}
  - {from: Django, to: Мама, label: "200: код отправлен", note: "Ответ ушёл через десятки миллисекунд: мама уже видит поле для кода."}
  - {from: Celery, to: Redis, label: "забрать задачу", note: "Свободный воркер Celery забирает задачу."}
  - {from: Celery, to: Почта, label: "SMTP: письмо с кодом", note: "Почта может отвечать секунду. Это никого не задерживает."}
  - {from: Почта, to: Мама, label: "письмо", note: "Письмо приходит через пару секунд."}
```

```exercise
id: burst-workers
type: number
title: Утренние напоминания
prompt: В 9:00 по Москве 30 000 мам должны получить напоминание о новой игре. Один воркер отправляет 25 писем в секунду. Сколько воркеров нужно, чтобы вся очередь разошлась за 5 минут?
answer: 4
tolerance: 0
unit: воркера
verify: |
  import math
  print(math.ceil(30_000 / (25 * 5 * 60)))
explain: |
  Один воркер за 5 минут отправит 7 500 писем, четыре — ровно 30 000. Обратите внимание: сайту для этого не нужно ни одного дополнительного сервера, а почтовый сервис получает ровный поток в 100 писем в секунду вместо всплеска. Часто ограничение ставят именно со стороны получателя: у почтовых сервисов есть лимит отправки в секунду.
```

````exercise
id: celery-logs
type: lab
title: Задача Celery вживую
prompt: |
  Запустите проект и откройте журнал воркера Celery:

  ```powershell
  docker compose logs -f celery
  ```

  На сайте `http://localhost:3000` запросите код для входа. В журнале появятся две строки про задачу `notifications.send_code_email`: `received` и `succeeded in …s`.

  Затем в другом окне посмотрите настройки воркера:

  ```powershell
  docker compose exec backend python manage.py shell -c "from config.celery import app; c = app.conf; print(c.task_acks_late, c.worker_prefetch_multiplier, c.task_time_limit, c.broker_transport_options)"
  ```
explain: |
  Между `received` и `succeeded` проходит время самой задачи; в режиме разработки письмо пишется в файл `backend/tmp_emails`, поэтому это миллисекунды. Ответ сайта при этом пришёл раньше, чем задача началась. Вторая команда напечатает четыре настройки: `False` — это `task_acks_late`, задача подтверждается при получении (об этом следующий урок); `4` — сколько задач воркер забирает про запас на каждый процесс; `300` — `task_time_limit` из `config/settings.py`, задачу дольше пяти минут Celery прервёт; `{}` — особых настроек брокера нет, значит `visibility_timeout` по умолчанию, час.
````

## Итог
- В запросе — только то, без чего нельзя ответить; остальное в очередь.
- Очередь — буфер: пик принимается мгновенно, а разбирается с удобной скоростью.
- В Django задачу ставят после фиксации транзакции: `transaction.on_commit(lambda: task.delay(...))`.

# Гарантии доставки {#delivery}

## Зачем это
Воркер взял задачу и упал: перезапуск контейнера, выкатка, нехватка памяти. Что стало с задачей? Ответ зависит от того, **когда** воркер сказал брокеру «я её взял», и от него зависит, придётся ли вам бороться с потерями или с дублями.

## Как это устроено
Брокер (Redis, RabbitMQ, Kafka, SQS) отдаёт сообщение и ждёт **подтверждения** (ack). Варианты:

| гарантия | как получается | что может случиться |
|---|---|---|
| не больше одного раза (at-most-once) | подтверждаем сразу при получении | упали посреди работы — сообщение потеряно |
| не меньше одного раза (at-least-once) | подтверждаем после выполнения | упали после работы, но до подтверждения — сообщение выполнится ещё раз |
| ровно один раз (exactly-once) | at-least-once + идемпотентная обработка | сообщение может прийти дважды, но эффект будет один |

«Ровно один раз» в доставке по сети невозможно: подтверждение тоже может потеряться. Поэтому на практике делают «не меньше одного раза» и **идемпотентную** обработку: повтор ничего не меняет.

В Celery по умолчанию `acks_late=False`: задача подтверждается, как только воркер её получил. С `acks_late=True` — после выполнения. У брокера Redis есть ещё `visibility_timeout` (по умолчанию час): неподтверждённая задача через час снова становится доступной. Подвох: задача с `acks_late`, которая работает дольше часа, начнёт выполняться второй раз, пока первая ещё идёт. То же случается с задачами, отложенными (`countdown`, `eta`) больше чем на час.

```exercise
id: acks-quiz
type: quiz
title: Воркер упал посреди письма
prompt: |
  Celery с настройками по умолчанию (`acks_late=False`). Воркер взял задачу «отправить код для входа» и в этот момент контейнер перезапустили. Что будет с задачей?
options:
  - Брокер отдаст её другому воркеру, письмо уйдёт с небольшой задержкой
  - Задача потеряна, письмо не уйдёт, пока мама не запросит код снова
  - Задача выполнится дважды, мама получит два письма
  - Celery сохранит задачу на диск и выполнит после перезапуска
answer: 1
explain: |
  Задача уже подтверждена, брокер про неё забыл. Для кода входа это терпимо: мама нажмёт «отправить ещё раз». Для письма о платеже — нет: такие задачи запускают с `acks_late=True` и пишут идемпотентными, чтобы повтор не прислал два письма. В нашем проекте уведомления пишутся в журнал `NotificationLog`, а задача `send_due` каждые 15 минут досылает пропущенное, и журнал не даёт отправить дубль.
```

```exercise
id: acks-late-quiz
type: quiz
title: Когда acks_late опасен
prompt: |
  Задача «пересчитать программу малыша» запущена с `acks_late=True` и обычно работает 2 минуты. Брокер — Redis с `visibility_timeout` по умолчанию (час). Что может пойти не так?
options:
  - Ничего, acks_late защищает от всех проблем
  - Если задачу отложили через countdown на 2 часа, она может выполниться несколько раз
  - Задача будет потеряна при падении воркера
  - Redis удалит задачу через час, если её никто не взял
answer: 1
explain: |
  Пока задача ждёт своего времени у воркера, она не подтверждена. Через час брокер считает её брошенной и отдаёт снова — другому воркеру, который тоже будет её держать. Отложенные на часы задачи лучше хранить в базе и запускать по расписанию (как `send_due` в нашем проекте), а `visibility_timeout` увеличивать с запасом над самой долгой задачей.
```

## Итог
- Подтверждение до работы — возможна потеря; после работы — возможен повтор.
- «Ровно один раз» = «не меньше одного раза» + идемпотентная обработка.
- Celery по умолчанию подтверждает при получении; `acks_late=True` — после выполнения.
- В брокере Redis задача без подтверждения дольше `visibility_timeout` выполнится снова.

# Идемпотентность {#idempotency}

## Зачем это
Повторы будут всегда: брокер доставит сообщение дважды, клиент повторит запрос после таймаута, платёжная система пришлёт уведомление ещё раз. Операция **идемпотентна**, если повтор не меняет результат. Сделать обработку идемпотентной — главный инструмент надёжности в распределённой системе.

## Как это устроено
Приёмы:

- **ключ идемпотентности**: клиент генерирует id операции один раз и повторяет его во всех попытках. Сервер помнит, какие ключи уже выполнены, и на повтор отвечает прошлым результатом. Так работает ЮKassa: в нашем проекте у платежа есть поле `idempotence_key` (UUID), и повторное создание платежа с тем же ключом вернёт тот же платёж, а не создаст второй;
- **уникальность в базе**: `INSERT … ON CONFLICT DO NOTHING` по ключу сообщения — второй раз запись просто не вставится;
- **монотонные статусы**: статус может только двигаться вперёд. Уведомление «платёж в ожидании», пришедшее после «оплачен», ничего не откатывает;
- **«установить», а не «прибавить»**: `UPDATE … SET status = 'paid'` идемпотентна, `SET balance = balance + 100` — нет.

Ещё одно правило из нашего проекта: телу уведомления не верят. Получив уведомление от ЮKassa, сервер сам спрашивает у неё статус платежа по id (`handle_webhook` в `billing/services.py`). Так подделанное или устаревшее уведомление ничего не испортит.

````exercise
id: payment-inbox
type: code
title: Уведомления о платежах
prompt: |
  Уведомления о платежах приходят «не меньше одного раза» и в любом порядке. Напишите класс `PaymentInbox` с методом `handle(payment_id, status)`:

  - статусы: `pending`, `succeeded`, `canceled`, `refunded`. У каждого ранг в словаре `RANK`; статус меняется, **только если ранг нового больше** ранга текущего (неизвестный платёж считается `pending`);
  - при переходе в `succeeded` добавьте в `self.log` запись `("grant", payment_id)` — открыть доступ;
  - при переходе в `refunded` **из `succeeded`** — запись `("revoke", payment_id)`;
  - `has_access(payment_id)` — открыт ли доступ сейчас (статус `succeeded`).

  ```python
  box = PaymentInbox()
  box.handle("p1", "succeeded")
  box.handle("p1", "succeeded")     # дубль: ничего
  box.handle("p1", "pending")       # опоздавшее: ничего
  box.log                           # [("grant", "p1")]
  ```
starter: |
  RANK = {"pending": 0, "canceled": 1, "succeeded": 1, "refunded": 2}

  class PaymentInbox:
      def __init__(self):
          self.status = {}      # payment_id -> статус
          self.log = []

      def handle(self, payment_id, status):
          self.status[payment_id] = status
          if status == "succeeded":
              self.log.append(("grant", payment_id))
          if status == "refunded":
              self.log.append(("revoke", payment_id))

      def has_access(self, payment_id):
          return self.status.get(payment_id) == "succeeded"
solution: |
  RANK = {"pending": 0, "canceled": 1, "succeeded": 1, "refunded": 2}

  class PaymentInbox:
      def __init__(self):
          self.status = {}
          self.log = []

      def handle(self, payment_id, status):
          current = self.status.get(payment_id, "pending")
          if RANK[status] <= RANK[current]:
              return
          self.status[payment_id] = status
          if status == "succeeded":
              self.log.append(("grant", payment_id))
          elif status == "refunded" and current == "succeeded":
              self.log.append(("revoke", payment_id))

      def has_access(self, payment_id):
          return self.status.get(payment_id) == "succeeded"
check: |
  import random
  from collections import Counter
  box = PaymentInbox()
  box.handle("p1", "succeeded"); box.handle("p1", "succeeded"); box.handle("p1", "pending")
  assert box.log == [("grant", "p1")], f"Дубль и опоздавшее уведомление ничего не должны менять: {box.log}"
  box = PaymentInbox()
  box.handle("p2", "refunded"); box.handle("p2", "succeeded")
  assert box.log == [] and not box.has_access("p2"), "Возврат пришёл раньше оплаты: доступ открывать нельзя"
  rnd = random.Random(5)
  stories = {}
  for i in range(300):
      stories[f"p{i}"] = rnd.choice([["pending", "succeeded"], ["pending", "canceled"], ["pending", "succeeded", "refunded"], ["pending"]])
  events = [(p, s) for p, st in stories.items() for s in st for _ in range(rnd.randint(1, 3))]
  rnd.shuffle(events)
  box = PaymentInbox()
  for p, s in events:
      box.handle(p, s)
  grants = Counter(p for a, p in box.log if a == "grant")
  revokes = Counter(p for a, p in box.log if a == "revoke")
  for p, st in stories.items():
      final = st[-1]
      assert box.status.get(p, "pending") == final, f"{p}: история {st}, итоговый статус {box.status.get(p)}"
      assert box.has_access(p) == (final == "succeeded")
      assert grants[p] <= 1 and revokes[p] <= 1, f"{p}: доступ открывали {grants[p]} раз(а)"
      if final == "succeeded":
          assert grants[p] == 1 and revokes[p] == 0
      if final == "refunded":
          assert grants[p] == revokes[p], f"{p}: доступ открыли, но не закрыли"
      if final in ("pending", "canceled"):
          assert grants[p] == 0
  print("уведомлений:", len(events), "открытий доступа:", sum(grants.values()), "закрытий:", sum(revokes.values()))
hints:
  - "Сначала узнайте текущий статус: `self.status.get(payment_id, \"pending\")`. Если `RANK[status] <= RANK[current]`, просто выйдите."
  - "Доступ закрывают, только если он был открыт: запись `revoke` — при переходе в `refunded` из `succeeded`, а не из `pending`."
explain: |
  Монотонный статус справляется и с дублями, и с перестановками: какое бы уведомление ни пришло последним, итог одинаков. Нужно только, чтобы история платежа в реальности шла вперёд по рангам — для платежей это так. В базе то же правило записывают условием: `UPDATE payment SET status = 'refunded' WHERE id = … AND status IN ('pending', 'succeeded')` — и смотрят, обновилась ли строка.
````

## Итог
- Идемпотентная операция при повторе не меняет результат.
- Приёмы: ключ идемпотентности, уникальность в базе, монотонные статусы, «установить» вместо «прибавить».
- Уведомлению извне не верят: статус перепроверяют у источника.

# Повторы: экспонента и разброс {#retries}

## Зачем это
Почта не ответила — задачу нужно повторить. Но если повторять сразу, а таких задач тысяча, почтовый сервер получит тысячу запросов в ту же секунду, когда только пытается подняться. Повторы должны отступать всё дальше и не ходить толпой.

## Как это устроено
**Экспоненциальная задержка**: перед попыткой номер `n` (считая с нуля) ждём `min(cap, base × 2ⁿ)`: 1, 2, 4, 8… секунд, но не больше потолка `cap`.

Если тысяча задач упала одновременно, они и повторят одновременно: через 1, 3, 7 секунд — синхронные залпы. Поэтому добавляют **разброс** (jitter):

- **полный** (full jitter): случайное время от 0 до `min(cap, base × 2ⁿ)`;
- **половинный** (equal jitter): половина задержки фиксирована, вторая половина случайна.

В нашем проекте задачи уведомлений объявлены с `autoretry_for=(Exception,), max_retries=3, retry_backoff=True` (`notifications/tasks.py`). В Celery `retry_backoff=True` включает экспоненту с основанием 1 секунда, потолком `retry_backoff_max=600` и полным разбросом (`retry_jitter=True` по умолчанию).

Что повторять бессмысленно: ошибки данных (неверный адрес, нарушение уникальности) — они упадут и в десятый раз. Такое сообщение называют **ядовитым** (poison message): после `max_retries` его откладывают в **очередь мёртвых сообщений** (dead letter queue, DLQ) — отдельную очередь или таблицу, куда смотрит человек.

````exercise
id: backoff
type: code
title: Залпы повторов
prompt: |
  Напишите `delay(attempt, base, cap, jitter, rnd)` — задержку перед повторной попыткой номер `attempt` (с нуля):

  - `d = min(cap, base * 2 ** attempt)`;
  - `jitter="none"` — ровно `d`;
  - `jitter="full"` — случайно от 0 до `d`: `rnd.uniform(0, d)`;
  - `jitter="equal"` — `d / 2 + rnd.uniform(0, d / 2)`.

  Проверка смоделирует тысячу задач, упавших в один момент, и посчитает самый плотный залп повторов за 0,1 секунды.
starter: |
  def delay(attempt, base, cap, jitter, rnd):
      return base
solution: |
  def delay(attempt, base, cap, jitter, rnd):
      d = min(cap, base * 2 ** attempt)
      if jitter == "full":
          return rnd.uniform(0, d)
      if jitter == "equal":
          return d / 2 + rnd.uniform(0, d / 2)
      return d
check: |
  import random
  r = random.Random(0)
  assert [delay(a, 1.0, 30.0, "none", r) for a in range(7)] == [1, 2, 4, 8, 16, 30, 30]
  for a in range(8):
      d = min(30.0, 2 ** a)
      x = delay(a, 1.0, 30.0, "full", r)
      y = delay(a, 1.0, 30.0, "equal", r)
      assert 0 <= x <= d, f"full: попытка {a}, задержка {x} вне [0, {d}]"
      assert d / 2 <= y <= d, f"equal: попытка {a}, задержка {y} вне [{d / 2}, {d}]"

  def peak(jitter, clients=1000, retries=5, seed=1):
      rnd = random.Random(seed)
      buckets = {}
      for _ in range(clients):
          t = 0.0
          for a in range(retries):
              t += delay(a, 1.0, 30.0, jitter, rnd)
              b = int(t * 10)
              buckets[b] = buckets.get(b, 0) + 1
      return max(buckets.values())

  none, full, equal = peak("none"), peak("full"), peak("equal")
  print(f"самый плотный залп за 0,1 с: без разброса {none}, полный {full}, половинный {equal}")
  assert none == 1000
  assert full < 250 and equal < 350, "Разброс должен разбить залпы"
hints:
  - "Сначала посчитайте `d = min(cap, base * 2 ** attempt)` — это задержка без разброса."
  - "Для `full` верните `rnd.uniform(0, d)`, для `equal` — `d / 2 + rnd.uniform(0, d / 2)`, иначе `d`."
explain: |
  Без разброса тысяча повторов бьёт в сервер одним залпом пять раз подряд, с полным разбросом самый плотный залп в 6–7 раз меньше. Полный разброс иногда даёт очень короткие задержки, половинный гарантирует хотя бы половину паузы; на практике обычно берут полный, его считают лучшим по суммарной нагрузке. Ещё важнее не повторять бесконечно: ограниченное число попыток, потом DLQ.
````

## Итог
- Задержка повтора растёт экспонентой до потолка: `min(cap, base × 2ⁿ)`.
- Разброс разбивает синхронные залпы повторов; полный разброс — разумный выбор по умолчанию.
- Ошибки данных не повторяют; после `max_retries` сообщение уходит в DLQ.

# Outbox: событие не потеряется {#outbox}

## Зачем это
Записать в базу и отправить задачу в брокер — две разные системы. Между ними всегда есть щель. Если поставить задачу внутри транзакции, воркер может начать её раньше, чем данные зафиксированы (или для данных, которые откатились). Если после фиксации — брокер в этот момент может быть недоступен, и задача пропадёт. Для писем о деньгах ни то, ни другое не годится.

## Как это устроено
Варианты и их щели:

| как ставим задачу | что может случиться |
|---|---|
| `task.delay()` внутри транзакции | задача стартует до `COMMIT` и не видит данных; транзакция откатилась, а задача ушла |
| `transaction.on_commit(lambda: task.delay())` | данные зафиксированы, но если Redis в этот момент недоступен — задача потеряна |
| **outbox** | событие пишется в таблицу `outbox` **в той же транзакции**, что и данные; отдельный процесс-ретранслятор читает неотправленные строки, отправляет в брокер и отмечает отправленными |

С outbox событие существует тогда и только тогда, когда зафиксированы данные. Ретранслятор может упасть между «отправил» и «отметил» — тогда событие уйдёт ещё раз, поэтому потребители должны быть идемпотентными (по id строки outbox). Вместо опроса таблицы ретранслятор может читать журнал изменений базы (CDC, например Debezium).

В нашем проекте задачи ставятся через `transaction.on_commit` (`notify_later` в `notifications/service.py`), и это правильный базовый вариант. Для регулярных уведомлений страховка уже есть: `send_due` каждые 15 минут проверяет журнал и досылает пропущенное. Outbox имеет смысл для единичных событий, которые нельзя потерять, — например, писем об оплате.

````exercise
id: outbox-relay
type: code
title: Ретранслятор
prompt: |
  Таблица outbox — список `self.rows`, строки вида `{"id": 1, "event": ..., "sent": False}`. Напишите класс `Outbox`:

  - `add(event)` — добавить строку со следующим `id` (1, 2, 3…), `sent=False`;
  - `relay(publish)` — по порядку `id` отправить все неотправленные строки: вызвать `publish(row["id"], row["event"])` и после успешного вызова отметить `sent=True`. Если `publish` бросил исключение — остановиться: эта строка и следующие останутся неотправленными до следующего вызова. Вернуть число отмеченных строк.

  Брокер в проверке иногда падает **до** приёма сообщения, а иногда **после** (сообщение принято, но ответ потерян). Потребитель отбрасывает дубли по `id`.
starter: |
  class Outbox:
      def __init__(self):
          self.rows = []

      def add(self, event):
          ...

      def relay(self, publish):
          sent = 0
          ...
          return sent
solution: |
  class Outbox:
      def __init__(self):
          self.rows = []

      def add(self, event):
          self.rows.append({"id": len(self.rows) + 1, "event": event, "sent": False})

      def relay(self, publish):
          sent = 0
          for row in self.rows:
              if row["sent"]:
                  continue
              try:
                  publish(row["id"], row["event"])
              except Exception:
                  break
              row["sent"] = True
              sent += 1
          return sent
check: |
  import random
  box = Outbox()
  for i in range(3):
      box.add(f"e{i}")
  assert [r["id"] for r in box.rows] == [1, 2, 3] and not any(r["sent"] for r in box.rows)
  got = []
  assert box.relay(lambda i, e: got.append((i, e))) == 3 and got == [(1, "e0"), (2, "e1"), (3, "e2")]
  assert box.relay(lambda i, e: got.append((i, e))) == 0 and len(got) == 3, "Отправленное не отправляем снова"

  rnd = random.Random(9)
  box = Outbox()
  delivered, seen, stats = [], set(), {"calls": 0, "repeats": 0}

  def flaky_publish(i, e):
      stats["calls"] += 1
      x = rnd.random()
      if x < 0.15:
          raise ConnectionError("брокер недоступен")
      if i in seen:
          stats["repeats"] += 1
      else:
          seen.add(i)
          delivered.append(e)
      if x < 0.25:
          raise TimeoutError("ответ потерян")

  for step in range(400):
      for _ in range(rnd.randint(0, 3)):
          box.add(f"заказ-{len(box.rows) + 1}")
      box.relay(flaky_publish)
  for _ in range(200):
      if all(r["sent"] for r in box.rows):
          break
      box.relay(flaky_publish)
  assert all(r["sent"] for r in box.rows), "В конце все строки должны быть отправлены"
  assert delivered == [r["event"] for r in box.rows], "Потребитель должен получить все события по порядку, без потерь"
  print(f"событий: {len(box.rows)}, вызовов publish: {stats['calls']}, повторных доставок (их отбросил потребитель): {stats['repeats']}")
hints:
  - "`add`: `id` — это `len(self.rows) + 1`."
  - "`relay`: пройдите по строкам, пропуская `sent`. Вызов `publish` оберните в `try/except Exception: break`; после успешного вызова — `row[\"sent\"] = True`."
explain: |
  Никакое падение брокера не теряет событий: строка остаётся неотправленной, пока `publish` не вернётся успешно. Цена — повторные доставки, когда сообщение дошло, а ответ потерялся; потребитель отбрасывает их по `id`. Порядок сохраняется, потому что ретранслятор останавливается на первой ошибке и не перепрыгивает строку. В настоящей базе ретранслятор берёт строки пачкой `SELECT … WHERE NOT sent ORDER BY id LIMIT 100 FOR UPDATE SKIP LOCKED`, чтобы несколько ретрансляторов не мешали друг другу.
````

## Итог
- Запись в базу и отправка в брокер — две системы, между ними щель.
- `on_commit` защищает от задач для откатившихся данных, но не от недоступного брокера.
- Outbox: событие пишется в той же транзакции, ретранслятор доставляет «не меньше одного раза».

# Очередь задач и журнал событий {#log}

## Зачем это
Celery с Redis или RabbitMQ — это **очередь задач**: сообщение получает один воркер, после выполнения оно исчезает. Kafka и похожие системы (Redpanda, Pulsar, Redis Streams) устроены как **журнал**: сообщения хранятся днями, их читает сколько угодно потребителей, каждый со своей позиции. Это другой инструмент для других задач.

## Как это устроено
Журнал (Kafka):

- **топик** разбит на **партиции**; сообщения с одинаковым ключом попадают в одну партицию (`hash(key) mod partitions`), и в ней строго упорядочены;
- потребитель помнит **смещение** (offset) — номер последнего прочитанного сообщения в каждой партиции;
- **группа потребителей** делит партиции: каждую партицию в группе читает ровно один потребитель. Поэтому потребителей больше, чем партиций, ставить бессмысленно — лишние будут простаивать;
- разные группы читают независимо: аналитика, поиск и уведомления получают один и тот же поток событий;
- можно **перечитать** прошлое, сдвинув смещение назад — например, после исправления ошибки в обработчике.

**Отставание** (consumer lag) — сколько сообщений записано, но ещё не прочитано группой. Главная метрика журнала: растущее отставание значит, что потребители не успевают.

| | очередь задач (Celery, RabbitMQ) | журнал (Kafka) |
|---|---|---|
| сообщение получает | один воркер | каждая группа потребителей |
| после обработки | удаляется | хранится до истечения срока |
| порядок | примерно по времени | строгий внутри партиции |
| перечитать прошлое | нельзя | можно |
| типичное применение | фоновые задачи | события, интеграции, аналитика |

```exercise
id: lag
type: number
title: Догнать журнал
prompt: Потребители на час остановили для выкатки, отставание выросло до 1 200 000 сообщений. Продюсеры пишут 5 000 сообщений в секунду. В группе 3 потребителя, каждый обрабатывает 2 000 в секунду. Через сколько минут после запуска отставание исчезнет?
answer: 20
tolerance: 0.01
unit: мин
verify: |
  print(1_200_000 / (3 * 2000 - 5000) / 60)
explain: |
  Группа обрабатывает 6 000 в секунду, но 5 000 из них — новые сообщения. Отставание сокращается всего на 1 000 в секунду: 1 200 секунд, то есть 20 минут. Это та же арифметика, что и с очередью в главе про очереди: при загрузке 83 % запас мощности маленький, и разбор накопленного идёт медленно. Добавить четвёртого потребителя ускорило бы разбор втрое — если партиций хотя бы четыре.
```

```exercise
id: partitions-quiz
type: quiz
title: Порядок событий малыша
prompt: События «открыта игра», «пройдена игра», «отменена подписка» отправляются в Kafka. Важно, чтобы события одного малыша обрабатывались строго по порядку. Как этого добиться?
options:
  - Сделать топик с одной партицией
  - Использовать id малыша как ключ сообщения
  - Отправлять события с задержкой в секунду, чтобы они не перепутались
  - Держать в группе одного потребителя
answer: 1
explain: |
  Одинаковый ключ — одна партиция, а внутри партиции порядок строгий, и её читает один потребитель группы. При этом разные малыши разложены по многим партициям и обрабатываются параллельно. Одна партиция или один потребитель тоже дали бы порядок, но ценой всей параллельности.
```

## Итог
- Очередь задач отдаёт сообщение одному воркеру и удаляет; журнал хранит и отдаёт каждой группе.
- В Kafka порядок строгий внутри партиции; ключ сообщения выбирает партицию.
- Потребителей в группе не больше, чем партиций; главная метрика — отставание.

# Босс главы: очередь с повторами {#boss}

Соберём всё в одну модель: брокер доставляет «не меньше одного раза», обработчик иногда падает, повторы идут с экспоненциальной задержкой, дубли отбрасываются, ядовитые сообщения уходят в DLQ.

````exercise
id: boss
type: code
boss: true
title: Воркер с повторами и DLQ
prompt: |
  Напишите `simulate(messages, handler, max_retries=3, base=1.0, cap=60.0)`.

  - `messages` — список `(время, msg_id, payload)` по времени прихода. Одно сообщение может прийти несколько раз.
  - Воркер один, обработка мгновенная. События обрабатываются по времени; при равном времени — в том порядке, в котором попали в очередь (пригодится `heapq` и счётчик).
  - Пришедшее сообщение с `msg_id`, который уже выполнен, уже в DLQ или ещё ждёт повтора, — дубль: увеличьте счётчик дублей и **не вызывайте** обработчик.
  - Иначе вызовите `handler(payload, attempt)` (`attempt` с нуля). Исключение — если `attempt < max_retries`, запланируйте повтор на `время + min(cap, base * 2 ** attempt)` с `attempt + 1`; иначе сообщение уходит в DLQ.

  Верните словарь:

  ```python
  {"done": {msg_id: время успеха}, "dead": [msg_id в порядке попадания в DLQ],
   "duplicates": число дублей, "attempts": всего вызовов handler}
  ```

  Пример: сообщение, обработчик которого падает на попытках 0 и 1, выполнится в момент `0 + 1 + 2 = 3`.
starter: |
  import heapq

  def simulate(messages, handler, max_retries=3, base=1.0, cap=60.0):
      heap = []
      seq = 0
      for t, msg_id, payload in messages:
          heapq.heappush(heap, (t, seq, msg_id, payload, 0, True))    # True — новое сообщение
          seq += 1
      done, dead = {}, []
      duplicates = attempts = 0
      while heap:
          t, _, msg_id, payload, attempt, fresh = heapq.heappop(heap)
          ...
          break
      return {"done": done, "dead": dead, "duplicates": duplicates, "attempts": attempts}
solution: |
  import heapq

  def simulate(messages, handler, max_retries=3, base=1.0, cap=60.0):
      heap = []
      seq = 0
      for t, msg_id, payload in messages:
          heapq.heappush(heap, (t, seq, msg_id, payload, 0, True))
          seq += 1
      done, dead = {}, []
      dead_set, waiting = set(), set()
      duplicates = attempts = 0
      while heap:
          t, _, msg_id, payload, attempt, fresh = heapq.heappop(heap)
          if fresh:
              if msg_id in done or msg_id in dead_set or msg_id in waiting:
                  duplicates += 1
                  continue
              waiting.add(msg_id)
          attempts += 1
          try:
              handler(payload, attempt)
          except Exception:
              if attempt < max_retries:
                  heapq.heappush(heap, (t + min(cap, base * 2 ** attempt), seq, msg_id, payload, attempt + 1, False))
                  seq += 1
              else:
                  waiting.discard(msg_id)
                  dead.append(msg_id)
                  dead_set.add(msg_id)
              continue
          waiting.discard(msg_id)
          done[msg_id] = t
      return {"done": done, "dead": dead, "duplicates": duplicates, "attempts": attempts}
check: |
  import random
  import zlib

  def handler(payload, attempt):
      if payload == "bad":
          raise ValueError("ядовитое сообщение")
      if payload == "flaky" and attempt < 2:
          raise ConnectionError("почта не ответила")

  r = simulate([(0, "a", "ok"), (0.5, "b", "ok")], handler)
  assert r == {"done": {"a": 0, "b": 0.5}, "dead": [], "duplicates": 0, "attempts": 2}, r
  r = simulate([(0, "x", "flaky")], handler)
  assert r["done"] == {"x": 3}, f"Падения на попытках 0 и 1: успех в момент 0 + 1 + 2 = 3, получили {r['done']}"
  r = simulate([(0, "x", "flaky"), (0.5, "x", "flaky"), (10, "x", "flaky")], handler)
  assert r["duplicates"] == 2 and r["attempts"] == 3, f"Дубль во время ожидания повтора и после успеха не обрабатываем: {r}"
  r = simulate([(0, "p", "bad"), (1, "q", "ok"), (20, "p", "bad")], handler)
  assert r["dead"] == ["p"] and r["attempts"] == 5 and r["duplicates"] == 1, f"Ядовитое: 4 попытки, потом DLQ, повтор после DLQ — дубль: {r}"

  def flaky3(payload, attempt):
      if attempt < 3:
          raise IOError
  r = simulate([(0, "c", "c")], flaky3, max_retries=3, base=10, cap=15)
  assert r["done"] == {"c": 40}, f"Задержки 10, 15, 15 (потолок): успех в 40, получили {r['done']}"

  rnd = random.Random(11)
  msgs, first = [], {}
  t = 0.0
  for i in range(2000):
      t += rnd.expovariate(50)
      mid = f"m{i}"
      msgs.append((t, mid, mid))
      first[mid] = t
      if rnd.random() < 0.2:
          msgs.append((t + rnd.uniform(0, 5), mid, mid))
  msgs.sort(key=lambda m: m[0])
  calls = {}

  def unstable(payload, attempt):
      calls[payload] = calls.get(payload, 0) + 1
      if zlib.crc32(f"{payload}/{attempt}".encode()) % 100 < 30:
          raise IOError("сбой")

  r = simulate(msgs, unstable)
  ids = set(first)
  assert set(r["done"]) | set(r["dead"]) == ids and not set(r["done"]) & set(r["dead"]), "Каждое сообщение должно быть либо выполнено, либо в DLQ"
  assert r["duplicates"] == len(msgs) - len(ids)
  assert r["attempts"] == sum(calls.values())
  assert all(calls[m] == 4 for m in r["dead"]), "В DLQ — только после 1 + max_retries попыток"
  for m, done_at in r["done"].items():
      fails = calls[m] - 1
      expected = first[m] + sum(min(60.0, 1.0 * 2 ** a) for a in range(fails))
      assert abs(done_at - expected) < 1e-9, f"{m}: успех в {done_at}, ожидалось {expected}"
  print(f"выполнено {len(r['done'])}, в DLQ {len(r['dead'])}, дублей {r['duplicates']}, вызовов {r['attempts']}")
hints:
  - "Если событие `fresh` (новое сообщение) и его `msg_id` уже выполнен, лежит в DLQ или ждёт повтора — это дубль. Для «ждёт повтора» заведите множество: добавляйте `msg_id` при первой обработке и убирайте при успехе или уходе в DLQ."
  - "Вызов обработчика оберните в `try/except Exception`. В `except`: при `attempt < max_retries` положите в кучу `(t + min(cap, base * 2 ** attempt), seq, msg_id, payload, attempt + 1, False)` и увеличьте `seq`; иначе — в DLQ."
  - "Без исключения: `done[msg_id] = t`. Не забудьте убрать `break` из заготовки."
explain: |
  Из 2 000 сообщений около двух десятков ушли в DLQ: им не повезло четыре раза подряд. Остальные выполнились, причём ни одно — дважды, хотя каждое пятое пришло повторно. Это и есть «ровно один раз» на практике: брокер доставляет «не меньше одного раза», а потребитель помнит, что уже сделано.

  В реальной системе множество выполненных `msg_id` хранится не в памяти, а в базе (уникальный индекс по id сообщения) или в Redis со сроком жизни чуть больше, чем максимальная задержка повторной доставки. DLQ разбирает человек: исправляет данные или код и возвращает сообщения в основную очередь.
````
