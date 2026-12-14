---
id: celery
number: 15
title: "Фоновые задачи: Celery, Redis, Beat"
summary: Как вынести письма и тяжёлую работу из запроса в очередь, не потерять задачи, не отправить письмо дважды и запускать работу по расписанию.
part: course
---

Читатели берут книги — пора присылать им письма: «книга выдана», «завтра
срок возврата». Отправлять письма прямо в запросе нельзя, и в этой главе
разберём, как это делают на Django: очередь, Redis, воркеры Celery и
расписание Beat.

В браузере Celery и Redis не запустить, поэтому сначала соберём очередь и
воркер на чистом Python — устроены они точно так же, — а настоящий код Celery
будем читать рядом.

# Зачем фоновые задачи {#why-background}

## Зачем это
Пользователь ждёт ответа на запрос. Всё, что ему не нужно увидеть сразу —
письма, отчёты, обработку картинок, — лучше сделать потом и в другом процессе.

## Как это устроено
Отправка письма через SMTP-сервер занимает секунды и иногда падает. Если
делать это внутри view, читатель смотрит на крутилку, а при сбое почты
получает ошибку 500, хотя книга уже выдана.

Решение — **очередь задач**:

- **продюсер** (Django-приложение) кладёт в очередь короткое сообщение «отправь
  письмо о выдаче 42» и сразу отвечает пользователю;
- **брокер** (обычно Redis или RabbitMQ) хранит сообщения, пока их не заберут;
- **воркер** — отдельный процесс (их может быть много), который забирает
  сообщения и выполняет задачи;
- **хранилище результатов** (result backend) — по желанию, если результат
  задачи кому-то нужен.

**Celery** — самая распространённая библиотека такой очереди для Python,
**Redis** — быстрая база «ключ — значение» в памяти, которую часто ставят
брокером. Модель очереди на чистом Python:

```python
from collections import deque

queue = deque()

def send_email(to, subject):
    print(f"Письмо для {to}: {subject}")

# «Django»: быстро кладём задачи и отвечаем пользователю
queue.append((send_email, ("anna@example.com", "Книга выдана")))
queue.append((send_email, ("boris@example.com", "Завтра срок возврата")))
print("Ответ пользователю отправлен, задач в очереди:", len(queue))

# «Воркер»: отдельный процесс берёт задачи по одной, по порядку
while queue:
    func, args = queue.popleft()
    func(*args)
```

`deque` — двусторонняя очередь из модуля `collections`: `append` кладёт в
конец, `popleft` быстро забирает из начала. У списка `pop(0)` тоже работает,
но на длинных списках медленно.

```vs
python: |
  from collections import deque

  queue = deque()
  queue.append(("send_email", "anna@example.com"))
  task, to = queue.popleft()
  print(task, to)
js: |
  // «фоном» в том же процессе: потеряется при перезапуске
  setTimeout(() => sendEmail("anna@example.com"), 0);

  // BullMQ: очередь в Redis + отдельный воркер
  await emailQueue.add("send", { to: "anna@example.com" });
  new Worker("email", async (job) => sendEmail(job.data.to));
note: |
  Celery для Python — то же, что BullMQ для Node: очередь в Redis и отдельные
  процессы-воркеры. А setTimeout или «запустить промис и не ждать» в Django не
  годятся: процессы gunicorn регулярно перезапускаются, и задача пропадёт вместе
  с процессом, а тяжёлая работа займёт процесс, который должен отвечать на запросы.
```

```exercise
id: quiz-background
type: quiz
prompt: Что из этого стоит вынести в фоновую задачу? Выберите все верные варианты.
options:
  - "Отправку письма «Книга выдана»"
  - "Ночной пересчёт популярности всех книг"
  - "Проверку, что книга доступна, перед выдачей"
  - "Сборку PDF-отчёта для библиотекаря на 500 страниц"
  - "Чтение списка книг для страницы каталога"
answer: [0, 1, 3]
explain: |
  В фон уходит то, что долго, может упасть или не нужно пользователю прямо
  сейчас. Проверка доступности и чтение каталога — это и есть ответ на запрос:
  без них отвечать нечего.
```

```exercise
id: mini-queue
type: code
title: Очередь своими руками
prompt: |
  Брокер хранит не функции, а текст: имя задачи и аргументы в JSON.
  Допишите две функции:

  - `enqueue(name, *args)` кладёт в конец `QUEUE` строку
    `json.dumps({"task": name, "args": list(args)})`; если задачи с таким
    именем нет в `TASKS` — `ValueError(f"Неизвестная задача: {name}")`;
  - `run_worker()` забирает сообщения из начала очереди, пока она не опустеет,
    вызывает `TASKS[имя](*аргументы)` и возвращает, сколько задач выполнил.
starter: |
  import json
  from collections import deque

  QUEUE = deque()
  LOG = []

  def send_email(to, subject):
      LOG.append(f"письмо {to}: {subject}")

  def resize_cover(book_id, width):
      LOG.append(f"обложка {book_id}: {width}px")

  TASKS = {"send_email": send_email, "resize_cover": resize_cover}

  def enqueue(name, *args):
      ...

  def run_worker():
      ...
solution: |
  import json
  from collections import deque

  QUEUE = deque()
  LOG = []

  def send_email(to, subject):
      LOG.append(f"письмо {to}: {subject}")

  def resize_cover(book_id, width):
      LOG.append(f"обложка {book_id}: {width}px")

  TASKS = {"send_email": send_email, "resize_cover": resize_cover}

  def enqueue(name, *args):
      if name not in TASKS:
          raise ValueError(f"Неизвестная задача: {name}")
      QUEUE.append(json.dumps({"task": name, "args": list(args)}))

  def run_worker():
      done = 0
      while QUEUE:
          message = json.loads(QUEUE.popleft())
          TASKS[message["task"]](*message["args"])
          done += 1
      return done
check: |
  import json

  QUEUE.clear()
  LOG.clear()
  enqueue("send_email", "anna@example.com", "Книга выдана")
  enqueue("resize_cover", 7, 300)
  assert len(QUEUE) == 2, f"После двух enqueue в очереди должно быть 2 сообщения, а их {len(QUEUE)}"
  assert all(isinstance(m, str) for m in QUEUE), "В очереди должны лежать строки JSON — так задачи хранит брокер"
  first = json.loads(QUEUE[0])
  assert first == {"task": "send_email", "args": ["anna@example.com", "Книга выдана"]}, f"Первое сообщение: получили {first!r}"
  assert LOG == [], "enqueue только кладёт задачу в очередь, выполнять её должен воркер"
  done = run_worker()
  assert done == 2, f"run_worker должен вернуть 2, вернул {done!r}"
  assert LOG == ["письмо anna@example.com: Книга выдана", "обложка 7: 300px"], f"Задачи выполняются по порядку, получили {LOG!r}"
  assert len(QUEUE) == 0, "После работы воркера очередь должна быть пустой"
  assert run_worker() == 0, "На пустой очереди run_worker возвращает 0"
  try:
      enqueue("unknown_task")
  except ValueError as e:
      assert "unknown_task" in str(e), f"В тексте ошибки должно быть имя задачи, получили {str(e)!r}"
  else:
      raise AssertionError("enqueue('unknown_task') должна бросить ValueError")
hints:
  - "`enqueue` проверяет имя (`name not in TASKS`) и добавляет строку `json.dumps(...)` через `QUEUE.append`."
  - "В `run_worker` — цикл `while QUEUE:`, внутри `message = json.loads(QUEUE.popleft())`."
  - "Дальше `TASKS[message[\"task\"]](*message[\"args\"])`, счётчик `done += 1` и `return done` после цикла."
explain: |
  Так и устроен настоящий брокер: в Redis лежит текст с именем задачи и
  аргументами, а воркер по имени находит функцию у себя в коде. Поэтому
  продюсер и воркер — разные процессы (и даже разные машины), которым нужен
  только общий код задач и общий брокер.
```

## Итог
- Долгое и ненадёжное (письма, отчёты, картинки) — в фоновые задачи.
- Продюсер кладёт сообщение в брокер (Redis), воркер забирает и выполняет.
- Сообщение — текст: имя задачи и аргументы в JSON.
- Celery — аналог BullMQ; `setTimeout` в Django не заменитель.

# Задача Celery и .delay() {#tasks-delay}

## Зачем это
Нужно превратить обычную функцию в задачу, которую можно поставить в очередь
одной строкой и при этом всё ещё вызывать напрямую — например, в тестах.

## Как это устроено
Celery подключают к проекту двумя файлами:

```python static
# config/celery.py
import os

from celery import Celery

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

app = Celery("config")
app.config_from_object("django.conf:settings", namespace="CELERY")
app.autodiscover_tasks()  # найдёт tasks.py во всех приложениях
```

```python static
# config/settings.py
CELERY_BROKER_URL = "redis://localhost:6379/0"
CELERY_RESULT_BACKEND = "redis://localhost:6379/1"  # если нужны результаты
CELERY_TIMEZONE = TIME_ZONE
```

Задачу объявляет декоратор `@shared_task` («общая» — не привязана к
конкретному объекту `app`, удобно для приложений):

```python static
# library/tasks.py
from celery import shared_task
from django.core.mail import send_mail

from .models import Loan


@shared_task
def send_loan_created(loan_id):
    loan = Loan.objects.select_related("user", "book").get(id=loan_id)
    send_mail(
        subject="Книга выдана",
        message=f"Вы взяли «{loan.book.title}». Вернуть до {loan.due_at:%d.%m}.",
        from_email=None,
        recipient_list=[loan.user.email],
    )
```

Как её запускать:

```python static
send_loan_created.delay(loan.id)                               # в очередь, выполнить как можно скорее
send_loan_created.apply_async(args=[loan.id], countdown=60)    # не раньше чем через 60 секунд
send_loan_created.apply_async(args=[loan.id], eta=loan.due_at - timedelta(days=1))  # к моменту времени
send_loan_created(loan.id)                                     # обычный вызов: здесь и сейчас

result = send_loan_created.delay(loan.id)
result.id      # id задачи
result.get()   # ждёт результат — в view так не делают, иначе зачем очередь
```

Воркер запускают отдельной командой (в Docker — отдельным сервисом,
глава 16):

```bash
celery -A config worker -l info
```

Как работает `.delay`, видно на модели: декоратор регистрирует функцию по
имени и добавляет ей атрибут-метод. Функции в Python — объекты, и атрибут им
можно добавить, как объекту в JS.

```python
from collections import deque

QUEUE = deque()
TASKS = {}

def task(func):
    TASKS[func.__name__] = func

    def delay(*args):
        QUEUE.append((func.__name__, args))

    func.delay = delay
    return func

@task
def send_loan_created(loan_id):
    print("Письмо о выдаче", loan_id)

send_loan_created.delay(42)
print("В очереди:", list(QUEUE))
name, args = QUEUE.popleft()
TASKS[name](*args)
```

```vs
python: |
  # static
  send_loan_created.delay(loan.id)
  send_loan_created.apply_async(args=[loan.id], countdown=60)
js: |
  await emailQueue.add("send-loan-created", { loanId: loan.id });
  await emailQueue.add("send-loan-created", { loanId: loan.id }, { delay: 60_000 });
note: |
  В BullMQ задача — это имя и данные, а обработчик живёт в воркере. В Celery
  функция и есть задача: тот же код вызывается и в Django (.delay кладёт
  сообщение), и в воркере (выполняет его). countdown — в секундах, а не в
  миллисекундах, как delay в BullMQ.
```

:::tip В тестах
В тестах очередь обычно не нужна: задачу вызывают как функцию
(`send_loan_created(loan.id)`) или включают `CELERY_TASK_ALWAYS_EAGER = True` —
тогда `.delay()` выполняет задачу сразу, в том же процессе.
:::

:::note django.tasks
В Django 6 появился встроенный модуль `django.tasks`: декоратор `@task` и
метод `.enqueue()` — общий интерфейс для фоновых задач. Воркера в нём нет,
для работы нужен сторонний бэкенд. Celery остаётся самым распространённым
выбором, и знания из этой главы переносятся на любую очередь.
:::

```exercise
id: predict-delay
type: predict
prompt: Что напечатает этот код?
code: |
  from collections import deque

  QUEUE = deque()

  def task(func):
      def delay(*args):
          QUEUE.append((func, args))
          print("в очереди:", func.__name__)
      func.delay = delay
      return func

  @task
  def send_email(to):
      print("письмо:", to)

  send_email("anna@example.com")
  send_email.delay("boris@example.com")
  print("ответ пользователю")
  while QUEUE:
      func, args = QUEUE.popleft()
      func(*args)
answer: |
  письмо: anna@example.com
  в очереди: send_email
  ответ пользователю
  письмо: boris@example.com
explain: |
  Обычный вызов выполняет задачу сразу, как любую функцию. `.delay` только
  кладёт её в очередь, поэтому письмо Борису уходит после ответа пользователю —
  когда до очереди доберётся «воркер».
```

```exercise
id: fill-task-decorator
type: fill
title: Свой @task
prompt: |
  Заполните пропуски `___` в декораторе `task`: он регистрирует функцию в
  `TASKS` по имени, добавляет ей метод `.delay`, который кладёт в очередь
  JSON-сообщение, и возвращает саму функцию, чтобы её можно было вызывать и
  напрямую. Воркер забирает сообщения из начала очереди.
starter: |
  import json
  from collections import deque

  QUEUE = deque()
  TASKS = {}
  OUTBOX = []

  def task(func):
      TASKS[func.___] = func

      def delay(*args):
          QUEUE.append(json.dumps({"task": func.__name__, "args": list(args)}))

      func.___ = delay
      return ___

  @task
  def send_email(to, subject):
      OUTBOX.append((to, subject))

  def run_worker():
      while QUEUE:
          message = json.loads(QUEUE.___())
          TASKS[message["task"]](*message["___"])
solution: |
  import json
  from collections import deque

  QUEUE = deque()
  TASKS = {}
  OUTBOX = []

  def task(func):
      TASKS[func.__name__] = func

      def delay(*args):
          QUEUE.append(json.dumps({"task": func.__name__, "args": list(args)}))

      func.delay = delay
      return func

  @task
  def send_email(to, subject):
      OUTBOX.append((to, subject))

  def run_worker():
      while QUEUE:
          message = json.loads(QUEUE.popleft())
          TASKS[message["task"]](*message["args"])
check: |
  QUEUE.clear()
  OUTBOX.clear()
  assert TASKS.get("send_email") is send_email, "Задача должна быть зарегистрирована в TASKS под своим именем"
  send_email("anna@example.com", "Привет")
  assert OUTBOX == [("anna@example.com", "Привет")], "Прямой вызов задачи выполняет её сразу"
  OUTBOX.clear()
  send_email.delay("boris@example.com", "Книга выдана")
  send_email.delay("vika@example.com", "Завтра срок")
  assert OUTBOX == [], ".delay не выполняет задачу, а только кладёт её в очередь"
  assert len(QUEUE) == 2, f"В очереди должно быть 2 сообщения, а их {len(QUEUE)}"
  run_worker()
  assert OUTBOX == [("boris@example.com", "Книга выдана"), ("vika@example.com", "Завтра срок")], f"Воркер выполняет задачи по порядку, получили {OUTBOX!r}"
hints:
  - Имя функции хранится в её атрибуте с двумя подчёркиваниями с каждой стороны.
  - "Пропуски: `__name__`, имя метода, который мы вызываем у задачи, то, что декоратор возвращает, метод `deque` для взятия из начала, ключ с аргументами."
  - "`func.__name__`, `func.delay = delay`, `return func`, `QUEUE.popleft()`, `message[\"args\"]`."
explain: |
  Декоратор возвращает ту же функцию, поэтому её можно вызвать напрямую, а
  `.delay` — дополнительный атрибут. `@shared_task` в Celery делает то же самое,
  только возвращает объект-задачу с `.delay`, `.apply_async` и настройками.
```

## Итог
- `config/celery.py` + настройки `CELERY_*`; задачи — в `tasks.py` с `@shared_task`.
- `.delay(...)` — в очередь; `.apply_async(countdown=..., eta=...)` — с задержкой.
- Прямой вызов выполняет задачу сразу — удобно в тестах.
- Воркер — отдельный процесс: `celery -A config worker -l info`.

# В задачу — id, а не объект {#ids-not-objects}

## Зачем это
Между `.delay()` и выполнением задачи проходят секунды, а с `countdown` —
часы и дни. Задача должна работать с актуальными данными, а не со снимком.

## Как это устроено
Аргументы задачи по умолчанию превращаются в JSON: так сообщение можно
положить в Redis и прочитать в другом процессе. Объект модели в JSON не
превращается:

```python django
import json
from django.conf import settings
from django.contrib.auth.models import User
from django.db import models
from django.utils import timezone
from django_lab import create_tables

class Book(models.Model):
    title = models.CharField(max_length=200)

class Loan(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="loans")
    book = models.ForeignKey(Book, on_delete=models.CASCADE, related_name="loans")
    taken_at = models.DateTimeField(default=timezone.now)
    due_at = models.DateTimeField()
    returned_at = models.DateTimeField(null=True, blank=True)

create_tables(Book, Loan)
anna = User.objects.create_user("anna", email="anna@example.com")
book = Book.objects.create(title="Мастер и Маргарита")
loan = Loan.objects.create(user=anna, book=book, due_at=timezone.now())

try:
    json.dumps({"task": "send_due_reminder", "args": [loan]})
except TypeError as error:
    print("Не получилось:", error)

print(json.dumps({"task": "send_due_reminder", "args": [loan.id]}))
```

Даже если бы объект можно было упаковать (Celery умеет pickle, но это
небезопасно и выключено по умолчанию), это был бы снимок на момент `.delay()`.
К моменту выполнения выдачу могут закрыть, книгу — переименовать, запись —
удалить. Поэтому правило простое:

- в задачу передают **id** (и другие простые значения: строки, числа);
- задача сама читает свежие данные из базы;
- задача готова к тому, что объекта уже нет или он изменился.

```python static
@shared_task
def send_due_reminder(loan_id):
    loan = Loan.objects.select_related("user", "book").filter(id=loan_id).first()
    if loan is None or loan.returned_at is not None:
        return  # выдачу удалили или книгу уже вернули — писать не о чем
    ...
```

```vs
python: |
  # static
  send_due_reminder.delay(loan.id)
js: |
  // BullMQ тоже хранит данные задачи как JSON
  await queue.add("send-due-reminder", { loanId: loan.id });
  // объект класса превратится в JSON.stringify(loan): методы и прототип пропадут,
  // даты станут строками, а данные — снимком на момент постановки
note: |
  В JS объект «пролезет» в JSON молча, но приедет обычным словарём со старыми
  данными. Python честно падает с TypeError — и это подсказка: передайте id.
```

```exercise
id: fix-pass-id
type: fix
title: Напоминание со старыми данными
django: true
prompt: |
  `schedule_reminder(loan)` падает с `TypeError`: объект `Loan` не превращается
  в JSON. Исправьте: в очередь должен уходить id выдачи, а задача
  `send_due_reminder` сама читает выдачу из базы. Если выдачи уже нет или книгу
  вернули (`returned_at` заполнен), задача ничего не отправляет.
starter: |
  import json
  from django.conf import settings
  from django.db import models
  from django.utils import timezone
  from django_lab import create_tables

  class Book(models.Model):
      title = models.CharField(max_length=200)

  class Loan(models.Model):
      user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="loans")
      book = models.ForeignKey(Book, on_delete=models.CASCADE, related_name="loans")
      taken_at = models.DateTimeField(default=timezone.now)
      due_at = models.DateTimeField()
      returned_at = models.DateTimeField(null=True, blank=True)

  create_tables(Book, Loan)

  QUEUE = []
  OUTBOX = []

  def send_due_reminder(loan):
      OUTBOX.append(f"{loan.user.email}: верните «{loan.book.title}»")

  TASKS = {"send_due_reminder": send_due_reminder}

  def delay(task, *args):
      # как брокер: аргументы превращаются в JSON
      QUEUE.append(json.dumps({"task": task.__name__, "args": list(args)}))

  def run_worker():
      while QUEUE:
          message = json.loads(QUEUE.pop(0))
          TASKS[message["task"]](*message["args"])

  def schedule_reminder(loan):
      delay(send_due_reminder, loan)
solution: |
  import json
  from django.conf import settings
  from django.db import models
  from django.utils import timezone
  from django_lab import create_tables

  class Book(models.Model):
      title = models.CharField(max_length=200)

  class Loan(models.Model):
      user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="loans")
      book = models.ForeignKey(Book, on_delete=models.CASCADE, related_name="loans")
      taken_at = models.DateTimeField(default=timezone.now)
      due_at = models.DateTimeField()
      returned_at = models.DateTimeField(null=True, blank=True)

  create_tables(Book, Loan)

  QUEUE = []
  OUTBOX = []

  def send_due_reminder(loan_id):
      loan = Loan.objects.select_related("user", "book").filter(id=loan_id).first()
      if loan is None or loan.returned_at is not None:
          return
      OUTBOX.append(f"{loan.user.email}: верните «{loan.book.title}»")

  TASKS = {"send_due_reminder": send_due_reminder}

  def delay(task, *args):
      # как брокер: аргументы превращаются в JSON
      QUEUE.append(json.dumps({"task": task.__name__, "args": list(args)}))

  def run_worker():
      while QUEUE:
          message = json.loads(QUEUE.pop(0))
          TASKS[message["task"]](*message["args"])

  def schedule_reminder(loan):
      delay(send_due_reminder, loan.id)
check: |
  import json
  from django.contrib.auth.models import User

  QUEUE.clear()
  OUTBOX.clear()
  Loan.objects.all().delete()
  Book.objects.all().delete()
  User.objects.all().delete()
  anna = User.objects.create_user("anna", email="anna@example.com")
  boris = User.objects.create_user("boris", email="boris@example.com")
  master = Book.objects.create(title="Мастер и Маргарита")
  run = Book.objects.create(title="Бег")
  morphine = Book.objects.create(title="Морфий")
  due = timezone.now()
  l1 = Loan.objects.create(user=anna, book=master, due_at=due)
  l2 = Loan.objects.create(user=boris, book=run, due_at=due)
  l3 = Loan.objects.create(user=anna, book=morphine, due_at=due)

  for loan in [l1, l2, l3]:
      try:
          schedule_reminder(loan)
      except TypeError as e:
          raise AssertionError(f"В очередь попал объект, а не id: {e}")
  args = [json.loads(m)["args"] for m in QUEUE]
  assert args == [[l1.id], [l2.id], [l3.id]], f"В сообщениях должны быть id выдач, получили {args!r}"

  # пока задачи ждут в очереди, данные меняются
  l2.returned_at = timezone.now()
  l2.save()
  l3.delete()
  Book.objects.filter(id=master.id).update(title="Мастер и Маргарита (подарочное издание)")

  run_worker()
  expected = ["anna@example.com: верните «Мастер и Маргарита (подарочное издание)»"]
  assert OUTBOX == expected, f"Ожидали одно письмо со свежим названием книги: {expected}, получили {OUTBOX!r}"
hints:
  - Поменяйте и то, что кладётся в очередь, и то, что принимает задача.
  - "В `schedule_reminder` — `delay(send_due_reminder, loan.id)`. Задача принимает `loan_id` и ищет выдачу: `Loan.objects.select_related(\"user\", \"book\").filter(id=loan_id).first()`."
  - "После поиска: `if loan is None or loan.returned_at is not None: return`, затем письмо как раньше."
explain: |
  Сообщение в очереди несёт только id, поэтому его можно сериализовать, а задача
  видит базу в момент выполнения: переименованную книгу, закрытую выдачу,
  удалённую запись. `filter(...).first()` вместо `get(...)` не роняет задачу,
  если объекта уже нет.
```

## Итог
- Аргументы задачи уходят в брокер как JSON — объект модели туда не пролезет.
- В задачу передают id, задача читает свежие данные сама.
- Объект могли удалить или изменить: `filter(...).first()` и проверка состояния.
- pickle вместо JSON — небезопасно; не включайте его ради объектов.

# Задача после коммита: on_commit {#on-commit}

## Зачем это
Задачу ставят в очередь, пока транзакция ещё не сохранена. Воркер может
опередить базу — или задача уйдёт про выдачу, которой так и не случилось.

## Как это устроено
**Транзакция** — группа изменений базы, которая сохраняется целиком
(commit) или отменяется целиком (rollback). В Django её открывает
`transaction.atomic()`; изменения видны другим процессам только после
выхода из блока.

```python static
with transaction.atomic():
    loan = Loan.objects.create(user=request.user, book=book, due_at=due)
    send_loan_created.delay(loan.id)   # плохо!
    book.is_available = False
    book.save()
```

Две проблемы:

1. Воркер быстрый: он берёт задачу, ищет выдачу по id — а транзакция ещё
   не закоммичена, и записи для него нет. `Loan.DoesNotExist`.
2. Если после `.delay()` что-то упадёт, транзакция откатится, а задача
   останется в очереди — письмо о выдаче, которой нет.

Решение — `transaction.on_commit(функция)`: Django вызовет функцию только
после успешного коммита, а при откате забудет о ней. В Celery 5.4+ есть
готовые сокращения `send_loan_created.delay_on_commit(loan.id)` и
`apply_async_on_commit(...)`.

```python static
with transaction.atomic():
    loan = Loan.objects.create(user=request.user, book=book, due_at=due)
    transaction.on_commit(lambda: send_loan_created.delay(loan.id))
    # или: send_loan_created.delay_on_commit(loan.id)
```

Как это выглядит в работе:

```python django
from django.db import transaction

def enqueue(text):
    print("  -> в очередь:", text)

print("Без транзакции on_commit вызывает функцию сразу:")
transaction.on_commit(lambda: enqueue("письмо 1"))

print("В транзакции — после выхода из блока:")
with transaction.atomic():
    transaction.on_commit(lambda: enqueue("письмо 2"))
    print("  конец блока")

print("При откате — никогда:")
try:
    with transaction.atomic():
        transaction.on_commit(lambda: enqueue("письмо 3"))
        raise ValueError("книга уже занята")
except ValueError as error:
    print("  откат:", error)
```

```vs
python: |
  # static
  with transaction.atomic():
      loan = Loan.objects.create(...)
      transaction.on_commit(lambda: send_loan_created.delay(loan.id))
js: |
  const loan = await prisma.$transaction(async (tx) => {
    const loan = await tx.loan.create({ data });
    await tx.book.update({ where: { id: bookId }, data: { isAvailable: false } });
    return loan;
  });
  await emailQueue.add("send-loan-created", { loanId: loan.id }); // уже после коммита
note: |
  В Prisma транзакция — это функция, и «после коммита» — просто следующая строка
  после await. В Django транзакция — блок with, который может быть вложен в
  другой (или во всю обработку запроса при ATOMIC_REQUESTS). Код внутри не знает,
  где будет коммит, поэтому «потом» регистрируют через on_commit.
```

:::trap Ловушка: lambda в цикле
В JS `for (let i ...)` создаёт новую переменную на каждом шаге, и замыкания
видят каждое своё значение. В Python переменная цикла одна, а lambda читает
её значение в момент вызова — то есть после цикла:

```python django
from django.db import transaction

with transaction.atomic():
    for loan_id in [1, 2, 3]:
        transaction.on_commit(lambda: print("письмо для выдачи", loan_id))
```

Все три lambda напечатают 3. Значение надо «заморозить»: `lambda
loan_id=loan_id: ...` (значение по умолчанию вычисляется сразу) или
`functools.partial(функция, loan_id)`.
:::

```exercise
id: predict-on-commit
type: predict
django: true
prompt: Что напечатает этот код?
code: |
  from django.db import transaction

  def enqueue(name):
      print("в очередь:", name)

  with transaction.atomic():
      print("создаём выдачу")
      transaction.on_commit(lambda: enqueue("письмо о выдаче"))
      print("конец блока")

  try:
      with transaction.atomic():
          transaction.on_commit(lambda: enqueue("письмо о второй выдаче"))
          raise ValueError("книга уже занята")
  except ValueError as error:
      print("откат:", error)

  transaction.on_commit(lambda: enqueue("без транзакции"))
  print("готово")
answer: |
  создаём выдачу
  конец блока
  в очередь: письмо о выдаче
  откат: книга уже занята
  в очередь: без транзакции
  готово
explain: |
  Внутри транзакции функция ждёт коммита — она выполняется после «конец блока».
  При откате она не вызывается вовсе. Вне транзакции коммитить нечего, и
  функция выполняется сразу.
```

```exercise
id: fix-late-binding
type: fix
title: Три письма одной выдаче
django: true
prompt: |
  `schedule_reminders([1, 2, 3])` должна после коммита поставить в очередь
  напоминания для выдач 1, 2 и 3. А в очереди оказывается `[3, 3, 3]`.
  Исправьте, сохранив `on_commit`.
starter: |
  from django.db import transaction

  QUEUE = []

  def enqueue_reminder(loan_id):
      QUEUE.append(loan_id)

  def schedule_reminders(loan_ids):
      with transaction.atomic():
          for loan_id in loan_ids:
              transaction.on_commit(lambda: enqueue_reminder(loan_id))
solution: |
  from functools import partial

  from django.db import transaction

  QUEUE = []

  def enqueue_reminder(loan_id):
      QUEUE.append(loan_id)

  def schedule_reminders(loan_ids):
      with transaction.atomic():
          for loan_id in loan_ids:
              transaction.on_commit(partial(enqueue_reminder, loan_id))
check: |
  from django.db import transaction

  QUEUE.clear()
  schedule_reminders([1, 2, 3])
  assert QUEUE == [1, 2, 3], f"Ожидали [1, 2, 3], получили {QUEUE!r}"

  QUEUE.clear()
  with transaction.atomic():
      schedule_reminders([4, 5])
      assert QUEUE == [], "Внутри внешней транзакции задачи ещё не должны попасть в очередь — нужен on_commit"
  assert QUEUE == [4, 5], f"После коммита ожидали [4, 5], получили {QUEUE!r}"

  QUEUE.clear()
  try:
      with transaction.atomic():
          schedule_reminders([6])
          raise RuntimeError("откат")
  except RuntimeError:
      pass
  assert QUEUE == [], "При откате транзакции задачи не должны попадать в очередь"
hints:
  - Проблема в том, когда lambda читает `loan_id`, — уже после цикла.
  - "Значение по умолчанию у параметра вычисляется в момент создания функции: `lambda loan_id=loan_id: ...`."
  - "`transaction.on_commit(lambda loan_id=loan_id: enqueue_reminder(loan_id))` или `transaction.on_commit(partial(enqueue_reminder, loan_id))` с `from functools import partial`."
explain: |
  lambda запоминает переменную, а не её значение, и читает её при вызове —
  после коммита, когда цикл давно закончился. `partial(enqueue_reminder, loan_id)`
  и параметр по умолчанию фиксируют значение на каждом шаге.
```

## Итог
- `.delay()` внутри транзакции — гонка с воркером и задачи от откатившихся данных.
- `transaction.on_commit(lambda: task.delay(obj.id))` или `task.delay_on_commit(obj.id)`.
- Без транзакции `on_commit` вызывает функцию сразу, при откате — никогда.
- lambda в цикле — фиксируйте значение через `partial` или параметр по умолчанию.

# Повторы при сбоях {#retries}

## Зачем это
Почтовый сервер не ответил, внешний API вернул 503. Через минуту всё
заработает — задача должна попробовать ещё раз сама.

## Как это устроено
Celery умеет повторять задачу при перечисленных исключениях:

```python static
from smtplib import SMTPException


@shared_task(
    autoretry_for=(SMTPException, ConnectionError),
    retry_backoff=True,      # паузы 1, 2, 4, 8… секунд
    retry_backoff_max=600,   # но не больше 10 минут
    retry_jitter=True,       # случайная пауза от 0 до расчётной
    max_retries=5,           # после 5 повторов — окончательная ошибка
)
def send_loan_created(loan_id):
    ...
```

**Экспоненциальная пауза** (exponential backoff) — каждая следующая пауза
вдвое длиннее: сервису дают время прийти в себя, а не добивают его
запросами. **Jitter** — случайный разброс, чтобы тысяча упавших задач не
вернулась в одну и ту же секунду.

Повторить можно и вручную, с `bind=True` задача получает себя первым
аргументом:

```python static
@shared_task(bind=True, max_retries=3)
def import_catalog(self, url):
    try:
        data = download(url)
    except TimeoutError as exc:
        raise self.retry(exc=exc, countdown=30)
    ...
```

Что повторять: временные сбои — сеть, таймауты, 503, блокировки. Что не
повторять: ошибки в коде и в данных — `ValueError`, `DoesNotExist`,
неправильный email. От повтора они не исчезнут.

```vs
python: |
  # static
  @shared_task(autoretry_for=(ConnectionError,), retry_backoff=True, max_retries=5)
  def send_loan_created(loan_id): ...
js: |
  await emailQueue.add("send-loan-created", { loanId }, {
    attempts: 6,
    backoff: { type: "exponential", delay: 1000 },
  });
note: |
  В BullMQ повторы настраивают при постановке задачи, в Celery — при объявлении.
  В BullMQ повторяется любая ошибка, а в Celery autoretry_for перечисляет,
  какие именно. И счёт разный: attempts в BullMQ — все попытки, max_retries в
  Celery — только повторы после первой.
```

```exercise
id: quiz-retry
type: quiz
prompt: При каких ошибках задаче отправки письма стоит повторяться автоматически? Выберите все верные варианты.
options:
  - "SMTP-сервер не ответил за 10 секунд"
  - "Почтовый API вернул 503 Service Unavailable"
  - "Выдачи с таким id нет в базе (Loan.DoesNotExist)"
  - "У читателя пустой email, и код задачи бросил ValueError"
answer: [0, 1]
explain: |
  Повтор лечит временные сбои снаружи. Отсутствующая запись и плохие данные
  останутся такими же и через минуту — повторы только забьют очередь.
```

```exercise
id: run-with-retries
type: code
title: Повторы с паузами
prompt: |
  Напишите `run_with_retries(func, args=(), retry_for=(), max_retries=3, base=1, cap=600)`,
  которая работает как `autoretry_for` + `retry_backoff`:

  - вызывает `func(*args)`; при успехе возвращает пару `(результат, паузы)`,
    где `паузы` — список пауз перед повторами;
  - исключение из `retry_for`: если повторов было меньше `max_retries`, добавляет
    паузу `min(cap, base * 2 ** номер_повтора)` (номер с нуля) и пробует снова;
    иначе пробрасывает исключение;
  - любое другое исключение пробрасывается сразу.

  Спать по-настоящему не нужно — паузы только записываются.
starter: |
  def run_with_retries(func, args=(), retry_for=(), max_retries=3, base=1, cap=600):
      return func(*args), []
solution: |
  def run_with_retries(func, args=(), retry_for=(), max_retries=3, base=1, cap=600):
      delays = []
      while True:
          try:
              return func(*args), delays
          except retry_for:
              if len(delays) >= max_retries:
                  raise
              delays.append(min(cap, base * 2 ** len(delays)))
check: |
  def flaky(failures, exc=ConnectionError):
      calls = []
      def func(x):
          calls.append(x)
          if len(calls) <= failures:
              raise exc("сбой")
          return x * 10
      return func, calls

  func, calls = flaky(2)
  result = run_with_retries(func, (4,), retry_for=(ConnectionError,))
  assert result == (40, [1, 2]), f"Два сбоя, затем успех: ожидали (40, [1, 2]), получили {result!r}"
  assert len(calls) == 3, f"Ожидали 3 вызова, было {len(calls)}"

  func, calls = flaky(100)
  try:
      run_with_retries(func, (1,), retry_for=(ConnectionError,), max_retries=3)
  except ConnectionError:
      pass
  else:
      raise AssertionError("Если сбои не прекращаются, после max_retries исключение должно пробрасываться")
  assert len(calls) == 4, f"Первая попытка + 3 повтора = 4 вызова, а было {len(calls)}"

  func, calls = flaky(1, exc=ValueError)
  try:
      run_with_retries(func, (1,), retry_for=(ConnectionError,))
  except ValueError:
      pass
  else:
      raise AssertionError("ValueError нет в retry_for — его надо пробросить сразу")
  assert len(calls) == 1, f"Ошибку не из retry_for не повторяем: ожидали 1 вызов, было {len(calls)}"

  func, calls = flaky(3)
  result = run_with_retries(func, (2,), retry_for=(ConnectionError, TimeoutError), max_retries=5, base=100, cap=300)
  assert result == (20, [100, 200, 300]), f"Паузы не больше cap: ожидали (20, [100, 200, 300]), получили {result!r}"

  func, calls = flaky(0)
  assert run_with_retries(func, (7,), retry_for=(ConnectionError,)) == (70, []), "Без сбоев — без пауз"
hints:
  - "Нужен цикл `while True:` с `try/except retry_for:` внутри — кортеж исключений можно передать в `except` напрямую."
  - "Номер повтора — это `len(delays)`: перед первым повтором пауз ещё нет. Голый `raise` в `except` пробрасывает текущее исключение."
  - "`try: return func(*args), delays` / `except retry_for: if len(delays) >= max_retries: raise` / `delays.append(min(cap, base * 2 ** len(delays)))`."
explain: |
  Это и есть логика `autoretry_for` с `retry_backoff`: перехватываются только
  перечисленные исключения, паузы растут как 1, 2, 4… и упираются в потолок,
  а после последнего повтора ошибка становится окончательной. Остальные
  исключения не перехватываются вовсе.
```

## Итог
- `autoretry_for=(...)`, `retry_backoff=True`, `retry_backoff_max`, `max_retries` — повторы с растущей паузой.
- `bind=True` и `self.retry(exc=..., countdown=...)` — повтор вручную.
- Повторяют временные сбои снаружи, а не ошибки в коде и данных.
- Jitter разносит повторы во времени.

# Идемпотентность: задача может выполниться дважды {#idempotency}

## Зачем это
Очереди гарантируют «хотя бы один раз», а не «ровно один». Письмо о сроке
возврата не должно прийти читателю дважды.

## Как это устроено
Когда задача выполнится повторно:

- воркер отправил письмо и упал, не успев подтвердить задачу брокеру
  (с `acks_late=True` задача вернётся в очередь);
- задача отправила письмо, упала на следующем шаге и ушла на повтор;
- `.delay()` вызвали дважды (двойной клик, повтор запроса);
- запущены два Beat, и расписание сработало дважды;
- с Redis задача с `countdown`/`eta` дольше часа может быть выдана второму
  воркеру (настройка `visibility_timeout`).

**Идемпотентная** операция — та, что при повторе не меняет результат. Задачу
делают идемпотентной так: перед действием проверяют «уже сделано?», и делают
это надёжно — уникальным ограничением в базе, а не `if exists()`. Журнал
отправок:

```python static
class NotificationLog(models.Model):
    loan = models.ForeignKey(Loan, on_delete=models.CASCADE, related_name="notifications")
    kind = models.CharField(max_length=30)   # "due_soon", "overdue"...
    sent_at = models.DateTimeField(default=timezone.now)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["loan", "kind"], name="unique_loan_notification"),
        ]
```

Второй `create` с той же парой `(loan, kind)` база отвергнет с
`IntegrityError` — даже если две копии задачи выполняются в одну и ту же
миллисекунду. Проверка `if not NotificationLog.objects.filter(...).exists()`
такого не гарантирует: обе копии могут успеть проверить до записи.

```python django
from django.conf import settings
from django.contrib.auth.models import User
from django.db import IntegrityError, models, transaction
from django.utils import timezone
from django_lab import create_tables

class Book(models.Model):
    title = models.CharField(max_length=200)

class Loan(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="loans")
    book = models.ForeignKey(Book, on_delete=models.CASCADE, related_name="loans")
    taken_at = models.DateTimeField(default=timezone.now)
    due_at = models.DateTimeField()
    returned_at = models.DateTimeField(null=True, blank=True)

class NotificationLog(models.Model):
    loan = models.ForeignKey(Loan, on_delete=models.CASCADE, related_name="notifications")
    kind = models.CharField(max_length=30)
    sent_at = models.DateTimeField(default=timezone.now)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["loan", "kind"], name="unique_loan_notification"),
        ]

create_tables(Book, Loan, NotificationLog)
anna = User.objects.create_user("anna", email="anna@example.com")
loan = Loan.objects.create(user=anna, book=Book.objects.create(title="Бег"), due_at=timezone.now())

def send_due_reminder(loan_id):
    try:
        with transaction.atomic():
            NotificationLog.objects.create(loan_id=loan_id, kind="due_soon")
            print("Письмо отправлено")
    except IntegrityError as error:
        print("Уже отправляли:", error)

send_due_reminder(loan.id)
send_due_reminder(loan.id)
print("Записей в журнале:", NotificationLog.objects.count())
```

Почему запись и отправка — в одном `atomic`: если письмо не ушло (исключение),
транзакция откатится, записи в журнале не будет, и повтор задачи отправит
письмо. А `atomic` вокруг `create` нужен ещё и потому, что в PostgreSQL после
`IntegrityError` вся текущая транзакция становится непригодной, пока её не
откатить, — внутренний `atomic` откатывает только себя.

Остаётся узкое окно: письмо ушло, а коммит не прошёл. Ровно один раз в
распределённой системе не гарантирует никто — выбирают, что хуже: изредка
два письма или изредка ни одного. Для напоминаний лучше лишнее письмо.

```vs
python: |
  # static
  class Meta:
      constraints = [
          models.UniqueConstraint(fields=["loan", "kind"], name="unique_loan_notification"),
      ]
js: |
  // BullMQ: задача с тем же jobId не добавится второй раз
  await queue.add("send-due-reminder", { loanId }, { jobId: `due-soon-${loanId}` });
  // Prisma: @@unique([loanId, kind]) в схеме — та же защита в базе
note: |
  Дедупликация в очереди (jobId) защищает от двойной постановки, но не от
  повторного выполнения после сбоя воркера. Уникальное ограничение в базе
  закрывает оба случая, поэтому журнал с UniqueConstraint — главный инструмент.
```

```exercise
id: idempotent-reminder
type: code
title: Напоминание без дублей
django: true
prompt: |
  Сделайте `send_due_reminder(loan_id)` идемпотентной с помощью журнала
  `NotificationLog` (вид уведомления — `"due_soon"`):

  - выдачи нет или книгу вернули — вернуть `"skipped"`;
  - напоминание уже отправляли — ничего не отправлять, вернуть `"duplicate"`;
  - иначе отправить письмо и вернуть `"sent"`;
  - если `send_email` бросила исключение, оно должно выйти наружу (Celery
    повторит задачу), а запись в журнале не должна остаться — иначе повтор
    решит, что письмо уже ушло.
starter: |
  from django.conf import settings
  from django.db import IntegrityError, models, transaction
  from django.utils import timezone
  from django_lab import create_tables

  class Book(models.Model):
      title = models.CharField(max_length=200)

  class Loan(models.Model):
      user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="loans")
      book = models.ForeignKey(Book, on_delete=models.CASCADE, related_name="loans")
      taken_at = models.DateTimeField(default=timezone.now)
      due_at = models.DateTimeField()
      returned_at = models.DateTimeField(null=True, blank=True)

  class NotificationLog(models.Model):
      loan = models.ForeignKey(Loan, on_delete=models.CASCADE, related_name="notifications")
      kind = models.CharField(max_length=30)
      sent_at = models.DateTimeField(default=timezone.now)

      class Meta:
          constraints = [
              models.UniqueConstraint(fields=["loan", "kind"], name="unique_loan_notification"),
          ]

  create_tables(Book, Loan, NotificationLog)

  OUTBOX = []
  BROKEN_INBOXES = set()

  def send_email(to, text):
      if to in BROKEN_INBOXES:
          raise ConnectionError(f"Почтовый сервер не принял письмо для {to}")
      OUTBOX.append((to, text))

  def send_due_reminder(loan_id):
      loan = Loan.objects.select_related("user", "book").filter(id=loan_id).first()
      if loan is None or loan.returned_at is not None:
          return "skipped"
      send_email(loan.user.email, f"Завтра срок возврата «{loan.book.title}»")
      return "sent"
solution: |
  from django.conf import settings
  from django.db import IntegrityError, models, transaction
  from django.utils import timezone
  from django_lab import create_tables

  class Book(models.Model):
      title = models.CharField(max_length=200)

  class Loan(models.Model):
      user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="loans")
      book = models.ForeignKey(Book, on_delete=models.CASCADE, related_name="loans")
      taken_at = models.DateTimeField(default=timezone.now)
      due_at = models.DateTimeField()
      returned_at = models.DateTimeField(null=True, blank=True)

  class NotificationLog(models.Model):
      loan = models.ForeignKey(Loan, on_delete=models.CASCADE, related_name="notifications")
      kind = models.CharField(max_length=30)
      sent_at = models.DateTimeField(default=timezone.now)

      class Meta:
          constraints = [
              models.UniqueConstraint(fields=["loan", "kind"], name="unique_loan_notification"),
          ]

  create_tables(Book, Loan, NotificationLog)

  OUTBOX = []
  BROKEN_INBOXES = set()

  def send_email(to, text):
      if to in BROKEN_INBOXES:
          raise ConnectionError(f"Почтовый сервер не принял письмо для {to}")
      OUTBOX.append((to, text))

  def send_due_reminder(loan_id):
      loan = Loan.objects.select_related("user", "book").filter(id=loan_id).first()
      if loan is None or loan.returned_at is not None:
          return "skipped"
      try:
          with transaction.atomic():
              NotificationLog.objects.create(loan=loan, kind="due_soon")
              send_email(loan.user.email, f"Завтра срок возврата «{loan.book.title}»")
      except IntegrityError:
          return "duplicate"
      return "sent"
check: |
  from django.contrib.auth.models import User

  OUTBOX.clear()
  BROKEN_INBOXES.clear()
  NotificationLog.objects.all().delete()
  Loan.objects.all().delete()
  Book.objects.all().delete()
  User.objects.all().delete()
  anna = User.objects.create_user("anna", email="anna@example.com")
  boris = User.objects.create_user("boris", email="boris@example.com")
  now = timezone.now()
  l_anna = Loan.objects.create(user=anna, book=Book.objects.create(title="Бег"), due_at=now)
  l_boris = Loan.objects.create(user=boris, book=Book.objects.create(title="Морфий"), due_at=now)
  l_back = Loan.objects.create(user=anna, book=Book.objects.create(title="Реквием"), due_at=now, returned_at=now)

  r = send_due_reminder(l_anna.id)
  assert r == "sent", f"Первый вызов: ожидали 'sent', получили {r!r}"
  r = send_due_reminder(l_anna.id)
  assert r == "duplicate", f"Второй вызов той же задачи: ожидали 'duplicate', получили {r!r}"
  assert len(OUTBOX) == 1, f"anna должна получить одно письмо, а получила {len(OUTBOX)}"
  assert NotificationLog.objects.filter(loan=l_anna, kind="due_soon").count() == 1, "В журнале должна быть одна запись due_soon для этой выдачи"

  assert send_due_reminder(l_back.id) == "skipped", "Книгу вернули — ожидали 'skipped'"
  assert send_due_reminder(999) == "skipped", "Выдачи нет — ожидали 'skipped'"

  BROKEN_INBOXES.add("boris@example.com")
  try:
      send_due_reminder(l_boris.id)
  except ConnectionError:
      pass
  else:
      raise AssertionError("Ошибка отправки должна выходить наружу — по ней Celery повторит задачу")
  assert not NotificationLog.objects.filter(loan=l_boris).exists(), "Письмо не ушло, а запись в журнале осталась — повтор его уже не отправит"
  BROKEN_INBOXES.clear()
  r = send_due_reminder(l_boris.id)
  assert r == "sent", f"Повтор после сбоя: ожидали 'sent', получили {r!r}"
  assert ("boris@example.com", "Завтра срок возврата «Морфий»") in OUTBOX, "Повтор должен доставить письмо boris"
hints:
  - "Нужны `NotificationLog.objects.create(...)`, `transaction.atomic()` и перехват `IntegrityError`."
  - "Запись в журнал и отправка — в одном блоке `with transaction.atomic():`, а сам блок — внутри `try: ... except IntegrityError: return \"duplicate\"`."
  - "`try:` / `with transaction.atomic():` / `NotificationLog.objects.create(loan=loan, kind=\"due_soon\")` / `send_email(...)` / `except IntegrityError: return \"duplicate\"` / после — `return \"sent\"`."
explain: |
  Уникальное ограничение делает «уже отправляли?» атомарным: второй `create`
  падает с `IntegrityError` при любой гонке. А общий `atomic` связывает запись и
  отправку: если письмо не ушло, запись откатывается, и повтор задачи доведёт
  дело до конца.
```

## Итог
- Очередь гарантирует «хотя бы один раз»: задача может выполниться дважды.
- Идемпотентность — журнал с `UniqueConstraint` и перехват `IntegrityError`.
- Запись в журнал и действие — в одном `transaction.atomic()`.
- `if exists()` не защищает от гонки; ограничение в базе — защищает.

# Celery Beat: расписание {#beat}

## Зачем это
Напоминания о сроке возврата должны рассылаться каждое утро сами, без
участия человека.

## Как это устроено
**Celery Beat** — отдельный процесс-будильник. Он ничего не выполняет сам:
в нужное время кладёт задачу в очередь, а выполняют её обычные воркеры.

```python static
# config/settings.py
from celery.schedules import crontab

CELERY_BEAT_SCHEDULE = {
    "remind-due-loans": {
        "task": "library.tasks.remind_due_loans",
        "schedule": crontab(hour=9, minute=0),     # каждый день в 09:00
    },
    "cleanup-login-codes": {
        "task": "accounts.tasks.cleanup_login_codes",
        "schedule": 60 * 60,                       # раз в час (в секундах)
    },
}
CELERY_TIMEZONE = TIME_ZONE   # 09:00 по чьим часам — важно
```

```bash
celery -A config beat -l info
```

`crontab(...)` повторяет синтаксис cron — строки из пяти полей
«минута час день_месяца месяц день_недели»:

| crontab | cron | когда |
|---|---|---|
| `crontab()` | `* * * * *` | каждую минуту |
| `crontab(minute=0)` | `0 * * * *` | каждый час |
| `crontab(minute=0, hour=9)` | `0 9 * * *` | каждый день в 09:00 |
| `crontab(minute=0, hour=9, day_of_week="mon-fri")` | `0 9 * * 1-5` | по будням в 09:00 |
| `crontab(minute="*/15")` | `*/15 * * * *` | каждые 15 минут |
| `crontab(minute=0, hour=3, day_of_month=1)` | `0 3 1 * *` | первого числа в 03:00 |

Beat должен быть запущен **ровно в одном экземпляре**: два Beat — каждая
задача по расписанию дважды. (Ещё одна причина делать задачи
идемпотентными.) Если расписание хочется менять из админки, есть пакет
`django-celery-beat`.

```vs
python: |
  # static
  CELERY_BEAT_SCHEDULE = {
      "remind-due-loans": {
          "task": "library.tasks.remind_due_loans",
          "schedule": crontab(hour=9, minute=0),
      },
  }
js: |
  import cron from "node-cron";

  cron.schedule("0 9 * * *", () => remindDueLoans());
note: |
  node-cron запускает функцию внутри процесса приложения: три копии сервера —
  три рассылки. Beat — один отдельный процесс, который только ставит задачу в
  очередь, а воркеров можно запустить сколько угодно. По сравнению с системным
  cron плюс в том, что задача сразу получает очередь, повторы и логи Celery.
```

```exercise
id: quiz-crontab
type: quiz
prompt: Когда сработает `crontab(minute=0, hour="*/3")`?
options:
  - "Каждые 3 минуты"
  - "В 00:00, 03:00, 06:00, … 21:00 каждый день"
  - "Три раза в день в случайное время"
  - "Каждые 3 часа после запуска Beat"
answer: 1
explain: |
  `*/3` в поле часа — «каждый час, делящийся на 3», а `minute=0` — в начале
  часа. Расписание привязано к часам (в `CELERY_TIMEZONE`), а не к моменту
  запуска Beat.
```

```exercise
id: cron-matches
type: code
title: Совпадает ли с расписанием
prompt: |
  Напишите `cron_matches(spec, moment)` — проверку, должно ли расписание
  сработать в минуту `moment` (`datetime`). `spec` — словарь с ключами
  `"minute"`, `"hour"`, `"day_of_week"`; отсутствующий ключ означает `"*"`.

  Значение поля — строка одного из видов:
  - `"*"` — любое значение;
  - `"*/N"` — значение делится на N;
  - `"N"` или список `"1,15,30"` — одно из чисел.

  Дни недели — как в cron: 0 — воскресенье, 1 — понедельник, … 6 — суббота.
  Такой номер даёт `moment.isoweekday() % 7`.
starter: |
  def cron_matches(spec, moment):
      return spec.get("minute") == str(moment.minute)
solution: |
  def field_matches(expr, value):
      if expr == "*":
          return True
      if expr.startswith("*/"):
          return value % int(expr[2:]) == 0
      return value in {int(part) for part in expr.split(",")}

  def cron_matches(spec, moment):
      values = {
          "minute": moment.minute,
          "hour": moment.hour,
          "day_of_week": moment.isoweekday() % 7,
      }
      return all(field_matches(spec.get(name, "*"), value) for name, value in values.items())
check: |
  from datetime import datetime

  def at(day, hour, minute):
      return datetime(2026, 12, day, hour, minute)

  daily = {"minute": "0", "hour": "9"}
  assert cron_matches(daily, at(1, 9, 0)) is True, "«0 9 * * *» должно сработать в 09:00"
  assert cron_matches(daily, at(1, 9, 1)) is False, "«0 9 * * *» не должно сработать в 09:01"
  assert cron_matches(daily, at(1, 10, 0)) is False, "«0 9 * * *» не должно сработать в 10:00"

  every15 = {"minute": "*/15"}
  assert cron_matches(every15, at(1, 10, 45)) is True, "«*/15» — 10:45 подходит"
  assert cron_matches(every15, at(1, 0, 0)) is True, "«*/15» — 00:00 подходит"
  assert cron_matches(every15, at(1, 10, 50)) is False, "«*/15» — 10:50 не подходит"

  twice = {"minute": "0,30", "hour": "*/3"}
  assert cron_matches(twice, at(1, 3, 30)) is True, "«0,30 */3» — 03:30 подходит"
  assert cron_matches(twice, at(1, 4, 30)) is False, "«0,30 */3» — 04:30 не подходит (4 не делится на 3)"

  weekdays = {"minute": "0", "hour": "9", "day_of_week": "1,2,3,4,5"}
  assert cron_matches(weekdays, at(1, 9, 0)) is True, "1 декабря 2026 — вторник, рассылка по будням должна сработать"
  assert cron_matches(weekdays, at(5, 9, 0)) is False, "5 декабря 2026 — суббота, по будням не срабатывает"
  assert cron_matches({"minute": "0", "hour": "12", "day_of_week": "0"}, at(6, 12, 0)) is True, "6 декабря 2026 — воскресенье, это день 0"
  assert cron_matches({}, at(3, 17, 23)) is True, "Пустое расписание — каждую минуту"
hints:
  - "Удобно завести помощника `field_matches(expr, value)` для одного поля и вызвать его для минут, часов и дня недели."
  - "`expr.startswith(\"*/\")` → `value % int(expr[2:]) == 0`; иначе — `value in {int(p) for p in expr.split(\",\")}`."
  - "В `cron_matches` соберите словарь `{\"minute\": moment.minute, \"hour\": moment.hour, \"day_of_week\": moment.isoweekday() % 7}` и проверьте `all(field_matches(spec.get(name, \"*\"), value) for ...)`."
explain: |
  Примерно так Beat и решает, пора ли: каждое поле расписания проверяется
  отдельно, а срабатывает оно, когда совпали все. `isoweekday() % 7` переводит
  нумерацию Python (понедельник — 1, воскресенье — 7) в нумерацию cron.
```

## Итог
- Beat — отдельный процесс, который по расписанию кладёт задачи в очередь.
- `CELERY_BEAT_SCHEDULE` + `crontab(minute=..., hour=..., day_of_week=...)` или число секунд.
- Beat — ровно один; часовой пояс — `CELERY_TIMEZONE`.
- Сравнение с node-cron: расписание отдельно, выполнение — в масштабируемых воркерах.

# Напоминания о сроке возврата {#reminders}

## Зачем это
Соберём всё вместе: каждое утро читатели, у которых завтра срок возврата,
получают письмо — каждый ровно одно.

## Как это устроено
Схема из двух задач:

```python static
# library/tasks.py
@shared_task
def remind_due_loans():
    """Запускает Beat каждое утро: находит выдачи и раздаёт работу."""
    tomorrow = timezone.localdate() + timedelta(days=1)
    loan_ids = list(
        Loan.objects.filter(returned_at__isnull=True, due_at__date=tomorrow)
        .values_list("id", flat=True)
    )
    for loan_id in loan_ids:
        send_due_reminder.delay(loan_id)
    return len(loan_ids)


@shared_task(autoretry_for=(SMTPException, ConnectionError), retry_backoff=True, max_retries=5)
def send_due_reminder(loan_id):
    """Одно письмо: идемпотентно, с журналом NotificationLog."""
    ...
```

Почему не отправить все письма в одной задаче: если упадёт двадцатое письмо,
повтор начнёт с первого. Отдельная задача на каждое письмо (**fan-out**,
«веер») повторяется независимо, а письма рассылают несколько воркеров
параллельно.

«Завтра» — по местному времени. `due_at` хранится в UTC (`USE_TZ = True`),
а поиск `due_at__date=...` переводит время в текущий часовой пояс Django
(`TIME_ZONE`) и только потом берёт дату:

```python django
from datetime import date, datetime, UTC
from django.conf import settings
from django.contrib.auth.models import User
from django.db import models
from django.utils import timezone
from django_lab import create_tables

class Book(models.Model):
    title = models.CharField(max_length=200)

class Loan(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="loans")
    book = models.ForeignKey(Book, on_delete=models.CASCADE, related_name="loans")
    taken_at = models.DateTimeField(default=timezone.now)
    due_at = models.DateTimeField()
    returned_at = models.DateTimeField(null=True, blank=True)

create_tables(Book, Loan)
anna = User.objects.create_user("anna")
loan = Loan.objects.create(user=anna, book=Book.objects.create(title="Бег"),
                           due_at=datetime(2026, 12, 2, 22, 30, tzinfo=UTC))

print("В UTC:", loan.due_at)
print("Найдена на 2 декабря:", Loan.objects.filter(due_at__date=date(2026, 12, 2)).exists())

with timezone.override("Europe/Moscow"):
    print("В Москве:", timezone.localtime(loan.due_at))
    print("Найдена на 3 декабря:", Loan.objects.filter(due_at__date=date(2026, 12, 3)).exists())
```

`timezone.override(...)` временно меняет текущий часовой пояс — в проекте
им служит `TIME_ZONE` из настроек.

```vs
python: |
  # static
  tomorrow = timezone.localdate() + timedelta(days=1)
  Loan.objects.filter(returned_at__isnull=True, due_at__date=tomorrow)
js: |
  // Prisma: границы «завтра» в нужном поясе приходится считать самим
  const start = startOfDay(addDays(nowInZone("Europe/Moscow"), 1));
  const end = addDays(start, 1);
  await prisma.loan.findMany({
    where: { returnedAt: null, dueAt: { gte: start, lt: end } },
  });
note: |
  __date в Django берёт дату уже в текущем часовом поясе, поэтому «завтра»
  считается по часам библиотеки, а не по UTC. В JS границы дня обычно считают
  вручную через date-fns-tz или Temporal.
```

```exercise
id: order-morning
type: order
prompt: Расставьте по порядку, что происходит каждое утро.
items:
  - "В 09:00 Beat кладёт задачу remind_due_loans в Redis"
  - "Воркер берёт remind_due_loans и находит выдачи со сроком завтра"
  - "Для каждой выдачи ставится send_due_reminder(loan_id)"
  - "Воркеры параллельно берут задачи send_due_reminder"
  - "Каждая задача пишет NotificationLog и отправляет письмо в одной транзакции"
explain: |
  Beat только будит систему, одна короткая задача раздаёт работу, а письма
  уходят отдельными задачами — каждая со своими повторами и защитой от дублей.
```

```exercise
id: loans-due-on
type: code
title: Кому напомнить
django: true
prompt: |
  Напишите `loans_due_on(day)`: QuerySet невозвращённых выдач, у которых срок
  (`due_at`) приходится на дату `day` **по текущему часовому поясу Django**,
  отсортированных по сроку.
starter: |
  from datetime import datetime, time, UTC
  from django.conf import settings
  from django.db import models
  from django.utils import timezone
  from django_lab import create_tables

  class Book(models.Model):
      title = models.CharField(max_length=200)

  class Loan(models.Model):
      user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="loans")
      book = models.ForeignKey(Book, on_delete=models.CASCADE, related_name="loans")
      taken_at = models.DateTimeField(default=timezone.now)
      due_at = models.DateTimeField()
      returned_at = models.DateTimeField(null=True, blank=True)

  create_tables(Book, Loan)

  def loans_due_on(day):
      start = datetime.combine(day, time.min, tzinfo=UTC)
      end = datetime.combine(day, time.max, tzinfo=UTC)
      return Loan.objects.filter(due_at__range=(start, end))
solution: |
  from datetime import datetime, time, UTC
  from django.conf import settings
  from django.db import models
  from django.utils import timezone
  from django_lab import create_tables

  class Book(models.Model):
      title = models.CharField(max_length=200)

  class Loan(models.Model):
      user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="loans")
      book = models.ForeignKey(Book, on_delete=models.CASCADE, related_name="loans")
      taken_at = models.DateTimeField(default=timezone.now)
      due_at = models.DateTimeField()
      returned_at = models.DateTimeField(null=True, blank=True)

  create_tables(Book, Loan)

  def loans_due_on(day):
      return Loan.objects.filter(returned_at__isnull=True, due_at__date=day).order_by("due_at")
check: |
  from datetime import date, datetime, UTC
  from django.contrib.auth.models import User

  Loan.objects.all().delete()
  Book.objects.all().delete()
  User.objects.all().delete()
  anna = User.objects.create_user("anna")
  book = Book.objects.create(title="Бег")

  def loan(y, mo, d, h, mi, returned=False):
      due = datetime(y, mo, d, h, mi, tzinfo=UTC)
      return Loan.objects.create(user=anna, book=book, due_at=due, returned_at=due if returned else None)

  late = loan(2026, 12, 2, 23, 59)
  early = loan(2026, 12, 2, 0, 0)
  loan(2026, 12, 3, 0, 0)
  loan(2026, 12, 2, 12, 0, returned=True)
  evening_before = loan(2026, 12, 1, 22, 30)

  got = list(loans_due_on(date(2026, 12, 2)))
  assert got == [early, late], f"В UTC на 2 декабря ожидали выдачи на 00:00 и 23:59 (без возвращённой), по сроку; получили {[str(l.due_at) for l in got]}"

  with timezone.override("Europe/Moscow"):
      got = list(loans_due_on(date(2026, 12, 2)))
  assert evening_before in got and late not in got, "По московскому времени 1 декабря 22:30 UTC — это уже 2 декабря, а 2 декабря 23:59 UTC — уже 3-е. Используйте поиск по дате в текущем часовом поясе: due_at__date"
hints:
  - "Нужны два условия: книга не возвращена (`returned_at__isnull=True`) и дата срока равна `day`."
  - "Поиск `due_at__date=day` сам переводит время в текущий часовой пояс; диапазон в UTC этого не делает."
  - "`return Loan.objects.filter(returned_at__isnull=True, due_at__date=day).order_by(\"due_at\")`."
explain: |
  `__date` превращает момент времени в дату по текущему часовому поясу, поэтому
  «завтра» совпадает с календарём читателей. Диапазон, построенный в UTC, сдвинул
  бы границы дня на три часа для Москвы.
```

## Итог
- Beat запускает одну задачу-диспетчер, она ставит по задаче на каждое письмо (fan-out).
- «Завтра» — `timezone.localdate() + timedelta(days=1)`.
- `due_at__date=...` учитывает текущий часовой пояс Django.
- Каждое письмо — отдельная задача: свои повторы, параллельные воркеры.

# Босс главы: напоминания без дублей {#boss}

Соберите всю цепочку на модели очереди: выдача ставит письмо только после
коммита, утренняя задача находит выдачи со сроком завтра и раздаёт работу,
а письмо-напоминание переживает повторы и двойной запуск Beat.

```exercise
id: boss-reminders
type: code
boss: true
title: Утренняя рассылка
django: true
prompt: |
  Модели, модель брокера (`delay`, `run_worker`) и почта (`send_email`) уже
  есть. `run_worker` повторяет упавшую задачу до трёх раз — как Celery с
  `autoretry_for`. Напишите три функции:

  1. `issue_loan(user, book, now)` — в `transaction.atomic()`: книга становится
     недоступной, создаётся `Loan` со сроком `now + timedelta(days=14)`;
     задача `"send_loan_created"` с id выдачи ставится через
     `transaction.on_commit`. Возвращает выдачу.
  2. `remind_due_loans(today)` — задача для Beat: для каждой невозвращённой
     выдачи со сроком завтра (`today + 1 день`, `due_at__date`) ставит
     `delay("send_due_reminder", loan.id)` и возвращает их количество.
  3. `send_due_reminder(loan_id)` — идемпотентная отправка с журналом
     `NotificationLog(kind="due_soon")`: `"skipped"` (нет выдачи или вернули),
     `"duplicate"` (уже отправляли), `"sent"`. Ошибка почты выходит наружу и
     не оставляет записи в журнале. Текст письма:
     `f"Завтра срок возврата «{loan.book.title}»"`.
starter: |
  import json
  from datetime import timedelta
  from django.conf import settings
  from django.db import IntegrityError, models, transaction
  from django.utils import timezone
  from django_lab import create_tables

  class Book(models.Model):
      title = models.CharField(max_length=200)
      is_available = models.BooleanField(default=True)

  class Loan(models.Model):
      user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="loans")
      book = models.ForeignKey(Book, on_delete=models.CASCADE, related_name="loans")
      taken_at = models.DateTimeField(default=timezone.now)
      due_at = models.DateTimeField()
      returned_at = models.DateTimeField(null=True, blank=True)

  class NotificationLog(models.Model):
      loan = models.ForeignKey(Loan, on_delete=models.CASCADE, related_name="notifications")
      kind = models.CharField(max_length=30)
      sent_at = models.DateTimeField(default=timezone.now)

      class Meta:
          constraints = [
              models.UniqueConstraint(fields=["loan", "kind"], name="unique_loan_notification"),
          ]

  create_tables(Book, Loan, NotificationLog)

  # --- модель брокера и почты (не меняйте) ---
  QUEUE = []
  OUTBOX = []
  BROKEN_INBOXES = set()
  FAILED = []

  def delay(task_name, *args):
      QUEUE.append(json.dumps({"task": task_name, "args": list(args)}))

  def run_worker(max_retries=3):
      while QUEUE:
          message = json.loads(QUEUE.pop(0))
          for attempt in range(max_retries + 1):
              try:
                  TASKS[message["task"]](*message["args"])
                  break
              except ConnectionError:
                  continue
          else:
              FAILED.append(message)

  def send_email(to, text):
      if to in BROKEN_INBOXES:
          raise ConnectionError(f"Почтовый сервер не принял письмо для {to}")
      OUTBOX.append((to, text))

  def send_loan_created(loan_id):
      loan = Loan.objects.select_related("user", "book").get(id=loan_id)
      send_email(loan.user.email, f"Вы взяли «{loan.book.title}»")

  # --- ваш код ---

  def issue_loan(user, book, now):
      ...

  def remind_due_loans(today):
      ...

  def send_due_reminder(loan_id):
      ...

  TASKS = {
      "send_loan_created": send_loan_created,
      "send_due_reminder": send_due_reminder,
  }
solution: |
  import json
  from datetime import timedelta
  from django.conf import settings
  from django.db import IntegrityError, models, transaction
  from django.utils import timezone
  from django_lab import create_tables

  class Book(models.Model):
      title = models.CharField(max_length=200)
      is_available = models.BooleanField(default=True)

  class Loan(models.Model):
      user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="loans")
      book = models.ForeignKey(Book, on_delete=models.CASCADE, related_name="loans")
      taken_at = models.DateTimeField(default=timezone.now)
      due_at = models.DateTimeField()
      returned_at = models.DateTimeField(null=True, blank=True)

  class NotificationLog(models.Model):
      loan = models.ForeignKey(Loan, on_delete=models.CASCADE, related_name="notifications")
      kind = models.CharField(max_length=30)
      sent_at = models.DateTimeField(default=timezone.now)

      class Meta:
          constraints = [
              models.UniqueConstraint(fields=["loan", "kind"], name="unique_loan_notification"),
          ]

  create_tables(Book, Loan, NotificationLog)

  # --- модель брокера и почты (не меняйте) ---
  QUEUE = []
  OUTBOX = []
  BROKEN_INBOXES = set()
  FAILED = []

  def delay(task_name, *args):
      QUEUE.append(json.dumps({"task": task_name, "args": list(args)}))

  def run_worker(max_retries=3):
      while QUEUE:
          message = json.loads(QUEUE.pop(0))
          for attempt in range(max_retries + 1):
              try:
                  TASKS[message["task"]](*message["args"])
                  break
              except ConnectionError:
                  continue
          else:
              FAILED.append(message)

  def send_email(to, text):
      if to in BROKEN_INBOXES:
          raise ConnectionError(f"Почтовый сервер не принял письмо для {to}")
      OUTBOX.append((to, text))

  def send_loan_created(loan_id):
      loan = Loan.objects.select_related("user", "book").get(id=loan_id)
      send_email(loan.user.email, f"Вы взяли «{loan.book.title}»")

  # --- ваш код ---

  def issue_loan(user, book, now):
      with transaction.atomic():
          book.is_available = False
          book.save()
          loan = Loan.objects.create(user=user, book=book, taken_at=now, due_at=now + timedelta(days=14))
          transaction.on_commit(lambda: delay("send_loan_created", loan.id))
      return loan

  def remind_due_loans(today):
      tomorrow = today + timedelta(days=1)
      loans = Loan.objects.filter(returned_at__isnull=True, due_at__date=tomorrow)
      count = 0
      for loan in loans:
          delay("send_due_reminder", loan.id)
          count += 1
      return count

  def send_due_reminder(loan_id):
      loan = Loan.objects.select_related("user", "book").filter(id=loan_id).first()
      if loan is None or loan.returned_at is not None:
          return "skipped"
      try:
          with transaction.atomic():
              NotificationLog.objects.create(loan=loan, kind="due_soon")
              send_email(loan.user.email, f"Завтра срок возврата «{loan.book.title}»")
      except IntegrityError:
          return "duplicate"
      return "sent"

  TASKS = {
      "send_loan_created": send_loan_created,
      "send_due_reminder": send_due_reminder,
  }
check: |
  import json
  from datetime import date, datetime, timedelta, UTC
  from django.contrib.auth.models import User
  from django.db import transaction

  for box in (QUEUE, OUTBOX, FAILED):
      box.clear()
  BROKEN_INBOXES.clear()
  NotificationLog.objects.all().delete()
  Loan.objects.all().delete()
  Book.objects.all().delete()
  User.objects.all().delete()
  anna = User.objects.create_user("anna", email="anna@example.com")
  boris = User.objects.create_user("boris", email="boris@example.com")
  vika = User.objects.create_user("vika", email="vika@example.com")
  titles = ["Мастер и Маргарита", "Бег", "Морфий", "Реквием", "Белая гвардия"]
  books = {t: Book.objects.create(title=t) for t in titles}

  # 1. Выдача: письмо только после коммита
  now = datetime(2026, 11, 10, 10, 0, tzinfo=UTC)
  with transaction.atomic():
      loan_master = issue_loan(anna, books["Мастер и Маргарита"], now)
      assert QUEUE == [], "Внутри транзакции задача ещё не должна попасть в очередь — используйте transaction.on_commit"
  assert [json.loads(m) for m in QUEUE] == [{"task": "send_loan_created", "args": [loan_master.id]}], f"После коммита ожидали одну задачу send_loan_created с id выдачи, получили {QUEUE!r}"
  loan_master.refresh_from_db()
  books["Мастер и Маргарита"].refresh_from_db()
  assert loan_master.due_at == now + timedelta(days=14), f"Срок — через 14 дней, получили {loan_master.due_at}"
  assert not books["Мастер и Маргарита"].is_available, "Выданная книга должна стать недоступной"
  try:
      with transaction.atomic():
          issue_loan(boris, books["Реквием"], now)
          raise RuntimeError("что-то пошло не так")
  except RuntimeError:
      pass
  assert len(QUEUE) == 1, "При откате транзакции письмо о выдаче не должно попасть в очередь"
  assert not Loan.objects.filter(book=books["Реквием"]).exists(), "При откате выдача не должна сохраниться"
  run_worker()
  assert OUTBOX == [("anna@example.com", "Вы взяли «Мастер и Маргарита»")], f"Письмо о выдаче: получили {OUTBOX!r}"
  OUTBOX.clear()

  # 2. Утренняя рассылка
  today = date(2026, 12, 1)
  due_tomorrow = datetime(2026, 12, 2, 15, 0, tzinfo=UTC)
  l_anna = issue_loan(anna, books["Бег"], due_tomorrow - timedelta(days=14))
  l_boris = issue_loan(boris, books["Морфий"], due_tomorrow - timedelta(days=14))
  l_back = issue_loan(vika, books["Реквием"], due_tomorrow - timedelta(days=14))
  l_back.returned_at = due_tomorrow - timedelta(days=3)
  l_back.save()
  issue_loan(vika, books["Белая гвардия"], due_tomorrow - timedelta(days=10))  # срок через 4 дня
  QUEUE.clear()
  BROKEN_INBOXES.add("boris@example.com")

  count = remind_due_loans(today)
  assert count == 2, f"Завтра срок у двух невозвращённых выдач (anna и boris), remind_due_loans вернула {count!r}"
  queued = sorted(json.loads(m)["args"][0] for m in QUEUE if json.loads(m)["task"] == "send_due_reminder")
  assert queued == sorted([l_anna.id, l_boris.id]), f"В очереди должны быть напоминания для выдач anna и boris, получили {queued!r}"
  run_worker()
  assert OUTBOX == [("anna@example.com", "Завтра срок возврата «Бег»")], f"Пока почта boris сломана, ушло только письмо anna; получили {OUTBOX!r}"
  assert not NotificationLog.objects.filter(loan=l_boris).exists(), "Письмо boris не ушло — записи в журнале быть не должно"
  assert len(FAILED) == 1, "Задача boris должна исчерпать повторы"

  # 3. Beat сработал второй раз, почта починилась
  BROKEN_INBOXES.clear()
  assert remind_due_loans(today) == 2, "Повторный запуск снова находит обе выдачи"
  run_worker()
  assert sorted(OUTBOX) == [("anna@example.com", "Завтра срок возврата «Бег»"), ("boris@example.com", "Завтра срок возврата «Морфий»")], f"После повтора: anna — по-прежнему одно письмо, boris — одно; получили {OUTBOX!r}"
  assert send_due_reminder(l_anna.id) == "duplicate", "Повторное напоминание anna должно вернуть 'duplicate'"
  assert send_due_reminder(l_back.id) == "skipped", "Возвращённая выдача — 'skipped'"
  assert send_due_reminder(999) == "skipped", "Несуществующая выдача — 'skipped'"
  assert NotificationLog.objects.filter(kind="due_soon").count() == 2, "В журнале по одной записи на anna и boris"
hints:
  - "Три независимые части: `issue_loan` (atomic + `on_commit`), `remind_due_loans` (запрос + `delay` в цикле), `send_due_reminder` (журнал + `IntegrityError`)."
  - "В `issue_loan` вызов `delay` оберните: `transaction.on_commit(lambda: delay(\"send_loan_created\", loan.id))`. В `remind_due_loans`: `Loan.objects.filter(returned_at__isnull=True, due_at__date=today + timedelta(days=1))`."
  - "В `send_due_reminder`: найти выдачу через `filter(id=loan_id).first()`, вернуть `\"skipped\"`; затем `try: with transaction.atomic(): NotificationLog.objects.create(loan=loan, kind=\"due_soon\"); send_email(...)` / `except IntegrityError: return \"duplicate\"` / `return \"sent\"`."
explain: |
  Каждая часть закрывает свою проблему очередей: `on_commit` не даёт воркеру
  опередить базу и не отправляет письма об откатившихся выдачах; в очередь уходят
  только id; диспетчер раздаёт письма отдельными задачами; журнал с уникальным
  ограничением в одной транзакции с отправкой переживает и повторы после сбоев,
  и двойной запуск Beat.
```
