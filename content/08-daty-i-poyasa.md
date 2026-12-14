---
id: dates-timezones
number: 8
title: Даты и часовые пояса
summary: date, datetime и timedelta, дни недели, форматы, часовые пояса через zoneinfo, летнее время и «прибавить месяц» без ошибок.
part: course
---

Даты — место, где ошибаются все: занятие «съезжает» на час, напоминание приходит
не в тот день, абонемент заканчивается 3 марта вместо 28 февраля. Модуль `datetime`
в Python устроен строже, чем `Date` в JavaScript, и помогает этих ошибок избежать —
если понимать несколько правил. Все примеры здесь — с фиксированными датами, чтобы результат
не зависел от того, когда вы запускаете код.

# date, time и datetime {#date-basics}

## Зачем это
Расписание занятий, срок доставки, дата встречи — почти в каждом приложении есть даты.
В Python для них модуль `datetime`, и в нём для дня, времени и момента — отдельные типы.

## Как это устроено
Четыре основных типа:

- `date` — календарный день без времени: 14 мая 2026;
- `time` — время суток без даты: 18:30;
- `datetime` — день и время вместе: 14 мая 2026, 18:30;
- `timedelta` — промежуток: 3 дня, 1 час 15 минут (о нём — в следующем уроке).

```python
from datetime import date, datetime, time

lesson_day = date(2026, 5, 14)
start = time(18, 30)
meeting = datetime(2026, 5, 14, 18, 30)

print(lesson_day, start, meeting)
print(lesson_day.year, lesson_day.month, lesson_day.day)
print(meeting.date(), meeting.time())
print(datetime.combine(lesson_day, start))
```

Текущие дата и время — `date.today()` и `datetime.now()`. В примерах и задачах этой главы
мы ими не пользуемся: результат зависел бы от дня запуска.

```vs
python: |
  from datetime import date

  d = date(2026, 5, 14)
  print(d.month)              # 5 — май
  moved = d.replace(day=31)   # новый объект
  print(d, moved)
js: |
  const d = new Date(2026, 4, 14);  // 4 — это май: месяцы с нуля
  console.log(d.getMonth());        // 4
  d.setDate(31);                    // меняет сам объект
  console.log(d);                   // 31 мая — старой даты больше нет
note: |
  Три отличия. Месяцы в Python считаются с 1, как в календаре. Даты неизменяемые
  (immutable): `replace` возвращает новый объект, а старый остаётся прежним — как строки.
  И у `Date` в JS всегда есть время и часовой пояс, а `date` в Python — просто день.
```

:::trap Ловушка для JS-разработчика
`new Date(2026, 1, 30)` в JS молча превращается во 2 марта. Python несуществующую дату
не создаст: `date(2026, 2, 30)` — `ValueError: day 30 must be in range 1..28 for month 2 in year 2026`.
А `d.year = 2027` — `AttributeError`: менять дату на месте нельзя, только `d.replace(year=2027)`.
:::

```exercise
id: predict-replace
type: predict
title: Новый объект
prompt: Что напечатает этот код?
code: |
  from datetime import date

  start = date(2026, 1, 31)
  print(start.month)
  later = start.replace(month=3)
  print(start, later)
  print(later > start)
  try:
      start.replace(month=2)
  except ValueError:
      print("такой даты нет")
  print(date(2026, 12, 31) < date(2027, 1, 1))
answer: |
  1
  2026-01-31 2026-03-31
  True
  такой даты нет
  True
explain: |
  Январь — это 1. `replace` вернул новую дату, `start` не изменился. Даты сравниваются
  обычными `<` и `>`. 31 февраля не бывает, поэтому `replace(month=2)` бросает `ValueError`,
  а не «перескакивает» на март, как сделал бы JS.
```

```exercise
id: quiz-march-first
type: quiz
title: Первое марта
prompt: Как в Python создать дату 1 марта 2026 года?
options:
  - "date(2026, 3, 1)"
  - "date(2026, 2, 1)"
  - "new date(2026, 3, 1)"
  - "date(\"2026-03-01\")"
answer: 0
explain: |
  Месяцы в Python считаются с 1, поэтому март — это 3. `new` в Python нет, а строку
  в дату превращает `date.fromisoformat("2026-03-01")` — конструктор строки не принимает.
```

## Итог
- `date` — день, `time` — время суток, `datetime` — день и время.
- Месяцы с 1; несуществующая дата — `ValueError`, а не «перескок».
- Даты неизменяемые: `replace(...)` возвращает новый объект.

# timedelta: промежутки времени {#timedelta}

## Зачем это
«Доставка через 3 дня», «до конца курса 5 недель», «встреча длилась 75 минут» — всё это
промежутки. В Python у них свой тип, `timedelta`, и арифметика с датами работает через него.

## Как это устроено
Дату можно сложить с `timedelta`, а разность двух дат — это `timedelta`.

```python
from datetime import date, datetime, timedelta

order_day = date(2026, 5, 14)
print(order_day + timedelta(days=3))       # срок доставки

course_start = date(2026, 2, 2)
today = date(2026, 5, 14)
diff = today - course_start
print(diff, type(diff).__name__)
print(diff.days)            # полных дней
print(diff.days // 7)       # полных недель
print(diff.days // 7 + 1)   # номер текущей недели курса, если считать с 1

meeting = datetime(2026, 5, 14, 19, 45) - datetime(2026, 5, 14, 18, 30)
print(meeting, meeting.total_seconds() / 60)
```

`timedelta` принимает `weeks`, `days`, `hours`, `minutes`, `seconds` (и миллисекунды), но
внутри хранит только дни, секунды и микросекунды. Месяцев и лет в нём нет — почему,
разберём в конце главы.

```vs
python: |
  from datetime import date

  start = date(2026, 3, 1)
  end = date(2026, 4, 1)
  print((end - start).days)
js: |
  const start = new Date(2026, 2, 1);
  const end = new Date(2026, 3, 1);
  const days = (end - start) / (24 * 60 * 60 * 1000);
  // 30.958333… в поясе с переходом на летнее время:
  // в марте в сутках бывает 23 часа
note: |
  В JS разность дат — миллисекунды, и дни из них получают делением. Если между датами
  был переход на летнее время, получится дробное число. В Python разность двух `date`
  считается по календарю и всегда даёт целые дни.
```

:::trap .seconds — это не «всего секунд»
У `timedelta(days=1, hours=2)` атрибут `.seconds` равен 7200 — это только «хвост» после
целых дней. Всего секунд — `.total_seconds()`, то есть 93600.0. Перепутать их — классическая
ошибка: на коротких промежутках всё сходится, а на длинных нет.
:::

````exercise
id: week-of-course
type: code
title: Неделя курса
prompt: |
  Курс начинается в день `start`. Неделя 1 — первые семь дней (включая `start`),
  неделя 2 — следующие семь и так далее. Напишите `week_of_course(start, day)`, которая
  возвращает номер недели для дня `day`. Если `day` раньше начала курса — верните 0.

  ```python
  week_of_course(date(2026, 2, 2), date(2026, 2, 8))   # 1
  week_of_course(date(2026, 2, 2), date(2026, 2, 9))   # 2
  ```
starter: |
  from datetime import date

  def week_of_course(start, day):
      return (day - start).days // 7
solution: |
  from datetime import date

  def week_of_course(start, day):
      if day < start:
          return 0
      return (day - start).days // 7 + 1
check: |
  from datetime import date as _date

  start = _date(2026, 2, 2)
  cases = [
      (_date(2026, 2, 2), 1),
      (_date(2026, 2, 8), 1),
      (_date(2026, 2, 9), 2),
      (_date(2026, 5, 14), 15),
      (_date(2026, 2, 1), 0),
      (_date(2026, 1, 10), 0),
  ]
  for day, expected in cases:
      result = week_of_course(start, day)
      assert result == expected, f"week_of_course({start}, {day}): ожидали {expected}, получили {result!r}"
hints:
  - "`(day - start).days // 7` даёт число полных недель, прошедших с начала: для первой недели это 0."
  - "Чтобы недели считались с 1, прибавьте единицу. А дни до начала обработайте отдельно — сравнением дат."
  - "`if day < start: return 0`, затем `return (day - start).days // 7 + 1`."
explain: |
  Разность дат — `timedelta`, его `.days` — целые дни. Целочисленное деление на 7 даёт
  число полных недель, а `+ 1` превращает его в номер недели. Без проверки `day < start`
  день накануне старта дал бы `-1 // 7 + 1 == 0` случайно, а за две недели до старта — `-1`.
````

```exercise
id: predict-timedelta-seconds
type: predict
title: Дни и секунды
prompt: Что напечатает этот код?
code: |
  from datetime import timedelta

  d = timedelta(days=1, hours=2, minutes=30)
  print(d)
  print(d.days, d.seconds)
  print(d.total_seconds())
  print(timedelta(hours=36))
  print(timedelta(hours=-1))
answer: |
  1 day, 2:30:00
  1 9000
  95400.0
  1 day, 12:00:00
  -1 day, 23:00:00
explain: |
  `timedelta` хранит дни и секунды отдельно: `.seconds` — только 2 ч 30 мин после целого
  дня, а `total_seconds()` — всё целиком. 36 часов нормализуются в «1 день и 12 часов».
  Отрицательный промежуток хранится как «минус один день плюс 23 часа» — поэтому такая запись.
```

## Итог
- `дата + timedelta(days=3)` — сдвиг, `дата2 - дата1` — `timedelta`.
- `(d2 - d1).days // 7` — полные недели; для номера недели с 1 прибавьте единицу.
- `.seconds` — только остаток после дней; всего секунд — `.total_seconds()`.

# Дни недели и начало недели {#weekday}

## Зачем это
Занятия по вторникам и четвергам, отчёт за неделю с понедельника, «ближайшая суббота» для
доставки — всё это требует знать день недели и уметь находить начало недели.

## Как это устроено
У даты два метода:

- `weekday()` — понедельник 0, …, воскресенье 6;
- `isoweekday()` — понедельник 1, …, воскресенье 7 (по стандарту ISO).

```python
from datetime import date, timedelta

DAYS = ["пн", "вт", "ср", "чт", "пт", "сб", "вс"]

d = date(2026, 5, 14)
print(d.weekday(), d.isoweekday(), DAYS[d.weekday()])

monday = d - timedelta(days=d.weekday())    # начало недели
sunday = monday + timedelta(days=6)         # конец недели
print(monday, sunday)

year, week, day = d.isocalendar()           # номер недели по ISO
print(year, week, day)
```

```vs
python: |
  from datetime import date

  sunday = date(2026, 5, 17)
  print(sunday.weekday())      # 6
  print(sunday.isoweekday())   # 7
js: |
  const sunday = new Date(2026, 4, 17);
  console.log(sunday.getDay()); // 0 — неделя в JS начинается с воскресенья
note: |
  В JS `getDay()` считает с воскресенья (0), а в Python неделя начинается с понедельника,
  как в России и в стандарте ISO. Поэтому формула «начало недели» в Python простая:
  `d - timedelta(days=d.weekday())`. В JS для понедельника приходится писать
  `(d.getDay() + 6) % 7`.
```

Ближайший нужный день недели находится остатком от деления на 7:

```python
from datetime import date, timedelta

def next_weekday(d, target):
    """Ближайший день недели target (0 — пн) начиная с d включительно."""
    return d + timedelta(days=(target - d.weekday()) % 7)

thursday = date(2026, 5, 14)
print(next_weekday(thursday, 5))   # ближайшая суббота
print(next_weekday(thursday, 3))   # четверг — это сегодня
print(next_weekday(thursday, 0))   # следующий понедельник
```

:::note Номер недели на стыке лет
Неделя по ISO принадлежит тому году, в котором её четверг. Поэтому
`date(2027, 1, 1).isocalendar()` — это `(2026, 53, 5)`: пятница 53-й недели 2026 года.
Для отчётов «за неделю» берите год из `isocalendar()`, а не `d.year`.
:::

````exercise
id: week-start-next-lesson
type: code
title: Расписание по дням недели
prompt: |
  Напишите две функции:

  - `week_start(d)` — понедельник той недели, в которую попадает `d`;
  - `next_lesson(d, weekdays)` — ближайшая дата занятия начиная с `d` включительно.
    `weekdays` — список дней недели занятий в формате `weekday()`:
    `[1, 3]` — вторник и четверг.

  ```python
  week_start(date(2026, 5, 14))             # date(2026, 5, 11)
  next_lesson(date(2026, 5, 15), [1, 3])    # date(2026, 5, 19) — вторник
  ```
starter: |
  from datetime import date, timedelta

  def week_start(d):
      ...

  def next_lesson(d, weekdays):
      ...
solution: |
  from datetime import date, timedelta

  def week_start(d):
      return d - timedelta(days=d.weekday())

  def next_lesson(d, weekdays):
      days_ahead = min((wd - d.weekday()) % 7 for wd in weekdays)
      return d + timedelta(days=days_ahead)
check: |
  from datetime import date as _date

  for day, expected in [
      (_date(2026, 5, 14), _date(2026, 5, 11)),
      (_date(2026, 5, 11), _date(2026, 5, 11)),
      (_date(2026, 5, 17), _date(2026, 5, 11)),
      (_date(2026, 3, 1), _date(2026, 2, 23)),
  ]:
      result = week_start(day)
      assert result == expected, f"week_start({day}): ожидали {expected} (понедельник), получили {result!r}"

  for day, weekdays, expected in [
      (_date(2026, 5, 14), [1, 3], _date(2026, 5, 14)),
      (_date(2026, 5, 15), [1, 3], _date(2026, 5, 19)),
      (_date(2026, 5, 17), [1, 3], _date(2026, 5, 19)),
      (_date(2026, 5, 12), [3, 1], _date(2026, 5, 12)),
      (_date(2026, 5, 13), [0], _date(2026, 5, 18)),
      (_date(2026, 12, 30), [5], _date(2027, 1, 2)),
  ]:
      result = next_lesson(day, weekdays)
      assert result == expected, f"next_lesson({day}, {weekdays}): ожидали {expected}, получили {result!r}"
hints:
  - "`d.weekday()` — сколько дней прошло с понедельника этой недели."
  - "Для одного дня недели `wd` число дней до него — `(wd - d.weekday()) % 7`: остаток делает его неотрицательным. Из нескольких дней нужен ближайший — `min`."
  - "`week_start`: `return d - timedelta(days=d.weekday())`. `next_lesson`: `days_ahead = min((wd - d.weekday()) % 7 for wd in weekdays)` и `return d + timedelta(days=days_ahead)`."
explain: |
  `weekday()` у понедельника равен 0, поэтому вычитание `weekday()` дней всегда приводит
  к понедельнику. Остаток `% 7` превращает разницу дней недели в «сколько дней ждать»:
  0 — сегодня, 6 — через шесть дней, даже если нужный день уже прошёл на этой неделе.
````

```exercise
id: quiz-weekday-numbers
type: quiz
title: Номера дней
prompt: |
  17 мая 2026 года — воскресенье. Что вернут `d.weekday()` и `d.isoweekday()` в Python
  и `getDay()` в JavaScript для этой даты?
options:
  - "6, 7 и 0"
  - "0, 1 и 0"
  - "7, 7 и 7"
  - "6, 0 и 6"
answer: 0
explain: |
  В Python неделя начинается с понедельника: `weekday()` для воскресенья — 6,
  `isoweekday()` — 7. В JS неделя начинается с воскресенья, и `getDay()` у него — 0.
```

## Итог
- `weekday()`: пн 0 … вс 6; `isoweekday()`: пн 1 … вс 7; в JS `getDay()`: вс 0.
- Начало недели — `d - timedelta(days=d.weekday())`.
- Дней до нужного дня недели — `(target - d.weekday()) % 7`.

# Форматы: strftime, strptime и ISO {#format}

## Зачем это
Показать дату пользователю как «14.05.2026», прочитать дату из формы или CSV, передать её
во фронтенд в JSON — каждый раз нужно превращать дату в строку и обратно.

## Как это устроено
- `strftime(формат)` (string format time) — дата → строка;
- `datetime.strptime(строка, формат)` (string parse time) — строка → дата;
- `isoformat()` и `fromisoformat()` — то же для стандартного формата ISO 8601.

```python
from datetime import date, datetime

dt = datetime(2026, 5, 4, 9, 5)
print(dt.strftime("%d.%m.%Y %H:%M"))
print(f"{dt:%d.%m.%Y}")             # формат прямо в f-строке
print(dt.isoformat())

parsed = datetime.strptime("14.05.2026 18:30", "%d.%m.%Y %H:%M")
print(repr(parsed))
print(date.fromisoformat("2026-05-14"))
print(datetime.fromisoformat("2026-05-14T18:30:00+03:00"))
print(datetime.fromisoformat("2026-05-14T15:30:00Z"))
```

Основные коды формата:

| Код | Что это | Пример |
|---|---|---|
| `%d` | день, две цифры | `04` |
| `%m` | месяц, две цифры | `05` |
| `%Y` | год, четыре цифры | `2026` |
| `%H` | часы 00–23 | `09` |
| `%M` | минуты | `05` |
| `%S` | секунды | `00` |
| `%A`, `%B` | день недели и месяц словом (по-английски) | `Monday`, `May` |

```vs
python: |
  from datetime import datetime, UTC

  moment = datetime(2026, 5, 14, 15, 30, tzinfo=UTC)
  print(moment.isoformat())
  print(moment.isoformat().replace("+00:00", "Z"))
  print(datetime(2026, 5, 14, 18, 30).isoformat(timespec="minutes"))
js: |
  const moment = new Date(Date.UTC(2026, 4, 14, 15, 30));
  console.log(moment.toISOString()); // "2026-05-14T15:30:00.000Z"

  new Date("2026-05-14");       // читается как полночь UTC
  new Date("2026-05-14T18:30"); // а это — как местное время компьютера
note: |
  `toISOString()` всегда переводит в UTC и пишет `Z` с миллисекундами. `isoformat()` пишет
  дату такой, какая она есть: со смещением `+00:00` или `+03:00`, если пояс задан, и без
  смещения, если нет. `fromisoformat` читает и `Z`, и `+03:00`, и строку без пояса — тогда
  получится «наивная» дата (о них — в следующем уроке).
```

:::trap %m и %M
`%m` — месяц, `%M` — минуты. Формат `"%d.%M.%Y"` прочитает «14.05.2026» без ошибки,
но как 14 января, 00:05. А `%B` и `%A` дают английские названия, и то в зависимости от
настроек системы. Для русских названий заведите свои списки.
:::

```exercise
id: human-date
type: code
title: Дата словами
prompt: |
  Напишите `human_date(d)`, которая возвращает дату по-русски:

  `human_date(date(2026, 5, 4))` → `"4 мая 2026, понедельник"`

  День — без ведущего нуля. Списки месяцев и дней недели уже есть в заготовке.
starter: |
  from datetime import date

  MONTHS = ["января", "февраля", "марта", "апреля", "мая", "июня",
            "июля", "августа", "сентября", "октября", "ноября", "декабря"]
  WEEKDAYS = ["понедельник", "вторник", "среда", "четверг", "пятница", "суббота", "воскресенье"]

  def human_date(d):
      return d.strftime("%d %B %Y, %A")
solution: |
  from datetime import date

  MONTHS = ["января", "февраля", "марта", "апреля", "мая", "июня",
            "июля", "августа", "сентября", "октября", "ноября", "декабря"]
  WEEKDAYS = ["понедельник", "вторник", "среда", "четверг", "пятница", "суббота", "воскресенье"]

  def human_date(d):
      return f"{d.day} {MONTHS[d.month - 1]} {d.year}, {WEEKDAYS[d.weekday()]}"
check: |
  from datetime import date as _date

  cases = [
      (_date(2026, 5, 4), "4 мая 2026, понедельник"),
      (_date(2026, 5, 14), "14 мая 2026, четверг"),
      (_date(2026, 1, 1), "1 января 2026, четверг"),
      (_date(2026, 3, 8), "8 марта 2026, воскресенье"),
      (_date(2026, 12, 31), "31 декабря 2026, четверг"),
  ]
  for day, expected in cases:
      result = human_date(day)
      assert result == expected, f"human_date({day}): ожидали {expected!r}, получили {result!r}"
hints:
  - "`%B` и `%A` дают английские слова, поэтому соберите строку сами из `d.day`, `d.month`, `d.year` и `d.weekday()`."
  - "Месяцы считаются с 1, а списки — с 0: название месяца — `MONTHS[d.month - 1]`. День недели — `WEEKDAYS[d.weekday()]`."
  - "`return f\"{d.day} {MONTHS[d.month - 1]} {d.year}, {WEEKDAYS[d.weekday()]}\"`."
explain: |
  Свои списки не зависят от настроек системы и дают правильный падеж («мая», а не «май»).
  `d.day` — число, поэтому ведущего нуля нет. Единственная тонкость — сдвиг на единицу:
  месяцы в датах с 1, а индексы списка с 0, тогда как `weekday()` уже начинается с 0.
```

```exercise
id: fix-strptime
type: fix
title: Все даты в январе
prompt: |
  Функция `parse_day(text)` должна превращать строку вида `"14.05.2026"` в
  `date(2026, 5, 14)`. Но все даты почему-то оказываются в январе. Исправьте.
starter: |
  from datetime import datetime

  def parse_day(text):
      return datetime.strptime(text, "%d.%M.%Y").date()
solution: |
  from datetime import datetime

  def parse_day(text):
      return datetime.strptime(text, "%d.%m.%Y").date()
check: |
  from datetime import date as _date

  for text, expected in [("14.05.2026", _date(2026, 5, 14)), ("01.12.2026", _date(2026, 12, 1)), ("29.02.2028", _date(2028, 2, 29))]:
      result = parse_day(text)
      assert result == expected, f"parse_day({text!r}): ожидали {expected}, получили {result!r}"
  try:
      parse_day("31.02.2026")
  except ValueError:
      pass
  else:
      raise AssertionError("31.02.2026 не существует: ожидали ValueError")
hints:
  - "Посмотрите на таблицу кодов формата: что означает `%M`?"
  - "`%M` — минуты, а месяц — `%m`. Месяц не был прочитан, и Python подставил январь."
  - "Формат должен быть `\"%d.%m.%Y\"`."
explain: |
  С `%M` строка «14.05.2026» разбиралась как «14-е число, 5 минут, 2026 год», а месяц по
  умолчанию — январь. С `%m` пятёрка попадает в месяц. `strptime` при этом проверяет дату
  целиком: 31 февраля он не пропустит.
```

## Итог
- `strftime` — дата в строку, `strptime` — строка в дату; `%m` — месяц, `%M` — минуты.
- `isoformat()` / `fromisoformat()` — стандартный формат ISO; для `Z` в конце — `replace("+00:00", "Z")`.
- `%A` и `%B` дают английские слова — для русского заведите свои списки.

# Наивные и осведомлённые datetime {#aware}

## Зачем это
«Встреча в 18:30» — по какому времени? Пока у даты нет часового пояса, это не момент,
а просто показания часов где-то на Земле. Для приложений с пользователями из разных городов
это главный источник ошибок.

## Как это устроено
В Python два вида `datetime`:

- **наивный** (naive) — без пояса, `tzinfo` равен `None`: «14 мая, 18:30 где-то»;
- **осведомлённый** (aware) — с поясом: «14 мая, 18:30 по Москве» — точный момент.

Пояс задают объектом `ZoneInfo` с названием из базы IANA — тем же, что в JS
`Intl.DateTimeFormat(..., { timeZone: "Europe/Moscow" })`. Для UTC есть готовая константа `UTC`.

```python
from datetime import datetime, UTC
from zoneinfo import ZoneInfo

naive = datetime(2026, 5, 14, 18, 30)
moscow = datetime(2026, 5, 14, 18, 30, tzinfo=ZoneInfo("Europe/Moscow"))

print(naive.tzinfo, moscow.tzinfo)
print(moscow.isoformat())
print(moscow.utcoffset())
print(moscow.astimezone(UTC))   # тот же момент по UTC
```

```vs
python: |
  from datetime import datetime
  from zoneinfo import ZoneInfo

  naive = datetime(2026, 5, 14, 18, 30)
  aware = datetime(2026, 5, 14, 18, 30, tzinfo=ZoneInfo("Europe/Moscow"))
  print(naive.isoformat())
  print(aware.isoformat())
js: |
  // Date — всегда момент (миллисекунды от 1970 года по UTC),
  // а показывается в поясе компьютера
  const d = new Date("2026-05-14T18:30:00+03:00");
  d.toISOString(); // "2026-05-14T15:30:00.000Z"

  // Новый API Temporal разделяет оба понятия, как Python:
  Temporal.PlainDateTime.from("2026-05-14T18:30");                // наивное
  Temporal.ZonedDateTime.from("2026-05-14T18:30[Europe/Moscow]"); // с поясом
note: |
  У `Date` нет «наивного» режима: это всегда момент, а пояс появляется только при выводе.
  Python, как и новый Temporal, различает «время на часах» (наивное) и «момент в поясе»
  (осведомлённое). Смешивать их нельзя: сравнение наивной и осведомлённой даты — `TypeError`.
```

:::trap datetime.now() — наивный
`datetime.now()` без аргументов возвращает наивное местное время компьютера, на сервере
это обычно UTC, у вас дома — Москва. `datetime.utcnow()` тоже наивный и устарел. Нужен
момент — пишите `datetime.now(UTC)` или `datetime.now(ZoneInfo("Europe/Moscow"))`.
В Django для этого есть `django.utils.timezone.now()`: при `USE_TZ = True` он возвращает
осведомлённое время в UTC.
:::

:::note Пояса на Windows
`ZoneInfo` берёт базу поясов из системы. В Windows её нет — её даёт пакет `tzdata`
с PyPI (`python -m pip install tzdata`). Django на Windows ставит его сам как зависимость.
:::

```exercise
id: predict-aware-compare
type: predict
title: Один момент или нет
prompt: Что напечатает этот код?
code: |
  from datetime import datetime, UTC
  from zoneinfo import ZoneInfo

  a = datetime(2026, 5, 14, 12, 0, tzinfo=UTC)
  b = datetime(2026, 5, 14, 15, 0, tzinfo=ZoneInfo("Europe/Moscow"))
  c = datetime(2026, 5, 14, 12, 0)
  print(a == b)
  print(a == c)
  try:
      print(a < c)
  except TypeError:
      print("TypeError")
  print(b.astimezone(UTC).hour)
answer: |
  True
  False
  TypeError
  12
explain: |
  Осведомлённые даты сравниваются как моменты: 15:00 по Москве — это 12:00 по UTC, значит
  `a == b`. Наивная `c` — «12:00 неизвестно где», с моментом она не равна, а сравнение
  `<` и вовсе запрещено: Python не угадывает пояс.
```

```exercise
id: fill-zoneinfo
type: fill
title: Встреча по UTC
prompt: |
  Заполните пропуски: создайте встречу 14 мая 2026 в 18:30 по Москве и переведите её в UTC.
starter: |
  from datetime import datetime, ___
  from zoneinfo import ___

  meeting = datetime(2026, 5, 14, 18, 30, tzinfo=___("Europe/Moscow"))
  in_utc = meeting.___(UTC)
  print(in_utc.isoformat())
solution: |
  from datetime import datetime, UTC
  from zoneinfo import ZoneInfo

  meeting = datetime(2026, 5, 14, 18, 30, tzinfo=ZoneInfo("Europe/Moscow"))
  in_utc = meeting.astimezone(UTC)
  print(in_utc.isoformat())
check: |
  from datetime import datetime as _dt, timedelta as _td, timezone as _tz

  assert meeting.utcoffset() == _td(hours=3), f"Москва — UTC+3, а у meeting смещение {meeting.utcoffset()}"
  assert in_utc.utcoffset() == _td(0), f"in_utc должен быть в UTC, а смещение {in_utc.utcoffset()}"
  assert in_utc == _dt(2026, 5, 14, 15, 30, tzinfo=_tz.utc), f"18:30 по Москве — это 15:30 по UTC, получили {in_utc}"
  assert LINES[-1] == "2026-05-14T15:30:00+00:00", f"Ожидали вывод 2026-05-14T15:30:00+00:00, получили {LINES[-1] if LINES else 'пустоту'}"
hints:
  - "Константа для UTC живёт в модуле `datetime`, класс пояса — в модуле `zoneinfo`."
  - "Перевод в другой пояс делает метод, название которого начинается с `astim…`."
  - "Пропуски по порядку: `UTC`, `ZoneInfo`, `ZoneInfo`, `astimezone`."
explain: |
  `ZoneInfo("Europe/Moscow")` делает дату осведомлённой, а `astimezone(UTC)` показывает
  тот же момент на часах UTC — 15:30 со смещением `+00:00`. Сам момент не изменился,
  поэтому `meeting == in_utc`.
```

```exercise
id: quiz-now
type: quiz
title: Что вернёт now()
prompt: Что возвращает `datetime.now()` без аргументов?
options:
  - "Наивный datetime: местное время компьютера, на котором работает код, без пояса"
  - "Осведомлённый datetime в UTC"
  - "Время в часовом поясе пользователя, открывшего страницу"
  - "Количество миллисекунд с 1970 года, как Date.now()"
answer: 0
explain: |
  `datetime.now()` читает часы компьютера и возвращает наивную дату: по ней не понять,
  в каком она поясе. На сервере это обычно UTC. Для моментов используйте `datetime.now(UTC)`,
  а в Django — `timezone.now()`. Аналог `Date.now()` — `time.time()`, но он в секундах.
```

## Итог
- Наивный `datetime` — без пояса, осведомлённый — с `tzinfo=ZoneInfo("…")` или `UTC`.
- Осведомлённые даты сравниваются как моменты; наивную с осведомлённой сравнить нельзя.
- `datetime.now()` — наивный; для моментов — `datetime.now(UTC)`, в Django — `timezone.now()`.

# Храним в UTC, показываем в поясе пользователя {#utc}

## Зачем это
Напоминание о встрече нужно отправить в 9:00 по времени пользователя, а сам пользователь
может жить в Калининграде или во Владивостоке. Правило, которое избавляет от путаницы:
хранить моменты в UTC, а переводить в местное время только для показа.

## Как это устроено
- В базе и в вычислениях — осведомлённые даты в UTC. Django при `USE_TZ = True` так и делает.
- У пользователя хранят название его пояса строкой: `"Asia/Vladivostok"`.
- Для показа — `moment.astimezone(ZoneInfo(user_tz))`.
- Время, которое ввёл пользователь, привязывают к его поясу и переводят в UTC.

```python
from datetime import datetime, UTC
from zoneinfo import ZoneInfo

reminder = datetime(2026, 5, 14, 21, 30, tzinfo=UTC)   # хранится в базе

for city in ["Europe/Kaliningrad", "Europe/Moscow", "Asia/Vladivostok"]:
    local = reminder.astimezone(ZoneInfo(city))
    print(f"{city:20} {local:%d.%m %H:%M} {local.date()}")
```

Один и тот же момент — 14 мая в Калининграде и уже 15 мая в Москве и во Владивостоке.
Поэтому вопрос «какой сегодня день у пользователя» всегда решается через его пояс:
`moment.astimezone(tz).date()`, а не `moment.date()`.

Обратное направление — пользователь во Владивостоке выбрал «15.05.2026 09:00»:

```python
from datetime import datetime, UTC
from zoneinfo import ZoneInfo

entered = datetime.strptime("15.05.2026 09:00", "%d.%m.%Y %H:%M")    # наивное
local = entered.replace(tzinfo=ZoneInfo("Asia/Vladivostok"))         # привязали пояс
print(local)
print(local.astimezone(UTC))                                         # для базы
```

```vs
python: |
  from datetime import datetime, UTC
  from zoneinfo import ZoneInfo

  moment = datetime(2026, 5, 14, 21, 30, tzinfo=UTC)
  local = moment.astimezone(ZoneInfo("Asia/Vladivostok"))
  print(local.hour, local.date())
js: |
  const moment = new Date("2026-05-14T21:30:00Z");
  moment.toLocaleString("ru-RU", { timeZone: "Asia/Vladivostok" });
  // "15.05.2026, 07:30:00" — только строка для показа
note: |
  В JS пояс пользователя обычно появляется только при форматировании: результат — строка,
  считать с ней нельзя. `astimezone` в Python возвращает полноценный `datetime` в нужном
  поясе: у него можно взять `.date()`, `.hour`, `.weekday()` и продолжать вычисления.
```

:::tip replace или astimezone
`replace(tzinfo=...)` приклеивает пояс к показаниям часов, не меняя их: «09:00 → 09:00 по
Владивостоку». `astimezone(...)` переводит момент: «09:00 по Владивостоку → 23:00 по UTC».
Первое — для времени, которое ввёл человек, второе — для перевода готового момента.
:::

````exercise
id: local-day-to-utc
type: code
title: День пользователя
prompt: |
  Напишите две функции:

  - `local_day(moment, tz_name)` — какой это календарный день у пользователя в поясе
    `tz_name`; `moment` — осведомлённый `datetime` (например, в UTC);
  - `to_utc(text, tz_name)` — пользователь в поясе `tz_name` ввёл время строкой
    `"15.05.2026 09:00"`; верните осведомлённый `datetime` этого момента в UTC.

  ```python
  local_day(datetime(2026, 5, 14, 21, 30, tzinfo=UTC), "Europe/Moscow")  # date(2026, 5, 15)
  to_utc("15.05.2026 09:00", "Asia/Vladivostok")  # datetime(2026, 5, 14, 23, 0, tzinfo=UTC)
  ```
starter: |
  from datetime import datetime, UTC
  from zoneinfo import ZoneInfo

  def local_day(moment, tz_name):
      return moment.date()

  def to_utc(text, tz_name):
      return datetime.strptime(text, "%d.%m.%Y %H:%M")
solution: |
  from datetime import datetime, UTC
  from zoneinfo import ZoneInfo

  def local_day(moment, tz_name):
      return moment.astimezone(ZoneInfo(tz_name)).date()

  def to_utc(text, tz_name):
      entered = datetime.strptime(text, "%d.%m.%Y %H:%M")
      return entered.replace(tzinfo=ZoneInfo(tz_name)).astimezone(UTC)
check: |
  from datetime import date as _date, datetime as _dt, timedelta as _td, timezone as _tz

  reminder = _dt(2026, 5, 14, 21, 30, tzinfo=_tz.utc)
  for city, expected in [
      ("Europe/Kaliningrad", _date(2026, 5, 14)),
      ("Europe/Moscow", _date(2026, 5, 15)),
      ("Asia/Vladivostok", _date(2026, 5, 15)),
  ]:
      result = local_day(reminder, city)
      assert result == expected, f"local_day(14.05 21:30 UTC, {city!r}): ожидали {expected}, получили {result!r}"

  result = to_utc("15.05.2026 09:00", "Asia/Vladivostok")
  assert result.tzinfo is not None, "to_utc должна возвращать осведомлённый datetime (с поясом)"
  assert result.utcoffset() == _td(0), f"Результат должен быть в UTC, а смещение {result.utcoffset()}"
  assert result == _dt(2026, 5, 14, 23, 0, tzinfo=_tz.utc), f"09:00 во Владивостоке 15.05 — это 23:00 UTC 14.05, получили {result}"
  result = to_utc("14.05.2026 00:30", "Europe/Moscow")
  assert result == _dt(2026, 5, 13, 21, 30, tzinfo=_tz.utc), f"00:30 по Москве 14.05 — это 21:30 UTC 13.05, получили {result}"
  result = to_utc("14.05.2026 00:30", "Europe/Kaliningrad")
  assert result == _dt(2026, 5, 13, 22, 30, tzinfo=_tz.utc), f"00:30 в Калининграде 14.05 — это 22:30 UTC 13.05, получили {result}"
hints:
  - "`local_day`: сначала переведите момент в пояс пользователя, потом берите дату."
  - "`to_utc`: строка → наивный `datetime` через `strptime`, затем `replace(tzinfo=ZoneInfo(tz_name))` и `astimezone(UTC)`."
  - "`return moment.astimezone(ZoneInfo(tz_name)).date()` и `return entered.replace(tzinfo=ZoneInfo(tz_name)).astimezone(UTC)`."
explain: |
  `moment.date()` дала бы день по UTC, а у пользователя в Москве уже наступило завтра.
  Во второй функции `replace` говорит «эти часы — по Владивостоку», а `astimezone(UTC)`
  находит тот же момент на часах UTC — именно его и сохраняют в базе.
````

```exercise
id: order-time-flow
type: order
title: Путь времени встречи
prompt: |
  Пользователь в Новосибирске назначает встречу, а её участник живёт в Калининграде.
  Расставьте шаги по порядку — от формы до экрана участника.
items:
  - "Прочитать строку из формы: strptime даёт наивный datetime"
  - "Привязать пояс автора: replace(tzinfo=ZoneInfo(\"Asia/Novosibirsk\"))"
  - "Перевести в UTC: astimezone(UTC)"
  - "Сохранить момент в базе"
  - "При показе перевести в пояс участника: astimezone(ZoneInfo(\"Europe/Kaliningrad\"))"
  - "Отформатировать для экрана: strftime(\"%d.%m.%Y %H:%M\")"
explain: |
  Наивное время из формы сначала получает пояс того, кто его ввёл, — иначе непонятно,
  какой это момент. В базе хранится UTC. Пояс зрителя появляется только в самом конце,
  при показе, поэтому один и тот же момент каждый видит в своём местном времени.
```

## Итог
- Храните моменты в UTC, а пояс пользователя — строкой вроде `"Asia/Vladivostok"`.
- «Какой день у пользователя» — `moment.astimezone(ZoneInfo(tz)).date()`.
- Введённое время: `replace(tzinfo=пояс_пользователя)`, затем `astimezone(UTC)`.

# Летнее время {#dst}

## Зачем это
В России часы сезонно не переводят с 2011 года, но у пользователей из Европы и Америки
переход на летнее время есть. Дважды в год в сутках бывает 23 или 25 часов, и наивная арифметика начинает
ошибаться на час.

## Как это устроено
Возьмём Берлин: зимой там UTC+1 (CET), летом UTC+2 (CEST). В 2026 году часы переводят
вперёд 29 марта в 02:00 → 03:00 и назад 25 октября в 03:00 → 02:00. `ZoneInfo` знает все
эти правила, и смещение зависит от даты:

```python
from datetime import datetime, UTC
from zoneinfo import ZoneInfo

berlin = ZoneInfo("Europe/Berlin")
winter = datetime(2026, 1, 14, 12, 0, tzinfo=berlin)
summer = datetime(2026, 7, 14, 12, 0, tzinfo=berlin)
print(winter.utcoffset(), winter.tzname())
print(summer.utcoffset(), summer.tzname())

# 29 марта времени 02:30 в Берлине не существует
gap = datetime(2026, 3, 29, 2, 30, tzinfo=berlin)
print(gap.astimezone(UTC).astimezone(berlin))   # «туда и обратно» — уже 03:30

# 25 октября 02:30 бывает дважды: fold выбирает, какое из двух
twice = datetime(2026, 10, 25, 2, 30, tzinfo=berlin)
print(twice.utcoffset(), twice.replace(fold=1).utcoffset())
```

Главное — арифметика. Сложение осведомлённой даты с `timedelta` в Python работает
**по часам на стене** (wall clock): «тот же час завтра».

```python
from datetime import datetime, timedelta, UTC
from zoneinfo import ZoneInfo

berlin = ZoneInfo("Europe/Berlin")
before = datetime(2026, 3, 28, 9, 0, tzinfo=berlin)   # суббота, 9:00
after = before + timedelta(days=1)                     # воскресенье, 9:00
print(after)

print(after - before)                                  # «1 день» по часам
print(after.astimezone(UTC) - before.astimezone(UTC))  # а реально прошло 23 часа
```

Отсюда два правила:

- **«В то же время завтра»** (ежедневное напоминание в 9:00) — прибавляйте `timedelta`
  к дате в поясе пользователя. Это то, что нужно.
- **«Сколько прошло на самом деле», «ровно через 24 часа»** — считайте в UTC:
  переведите обе даты через `astimezone(UTC)`, потом вычитайте или прибавляйте.

```vs
python: |
  from datetime import datetime, timedelta, UTC
  from zoneinfo import ZoneInfo

  berlin = ZoneInfo("Europe/Berlin")
  start = datetime(2026, 3, 28, 12, 0, tzinfo=berlin)

  same_time = start + timedelta(hours=24)                              # по часам на стене
  exact = (start.astimezone(UTC) + timedelta(hours=24)).astimezone(berlin)  # реальные 24 часа
  print(same_time)
  print(exact)
js: |
  // Temporal различает «календарные» и «точные» единицы:
  const start = Temporal.ZonedDateTime.from("2026-03-28T12:00[Europe/Berlin]");
  start.add({ days: 1 });   // 2026-03-29T12:00+02:00 — по часам на стене
  start.add({ hours: 24 }); // 2026-03-29T13:00+02:00 — ровно 24 часа

  // А Date считает только в миллисекундах — всегда «точно»
note: |
  В Temporal `days: 1` и `hours: 24` — разные вещи. В Python `timedelta(days=1)` и
  `timedelta(hours=24)` — один и тот же объект, и оба прибавляются по часам на стене.
  Нужны точные часы — уходите в UTC и возвращайтесь обратно.
```

:::trap Разность в одном поясе игнорирует переход
Если у двух дат один и тот же `tzinfo`, вычитание сравнивает показания часов, не глядя
на смещения. Поэтому `after - before` выше — «1 день», хотя прошло 23 часа. Для реальной
длительности всегда переводите обе даты в UTC.
:::

```exercise
id: fix-hours-between
type: fix
title: Сколько часов прошло
prompt: |
  Функция `hours_between(start, end)` должна возвращать, сколько **реальных** часов прошло
  между двумя осведомлёнными датами. Для обычных дней всё верно, но в ночь перехода на
  летнее время в Берлине она насчитывает 24 часа вместо 23. Исправьте.
starter: |
  from datetime import datetime, UTC

  def hours_between(start, end):
      return (end - start).total_seconds() / 3600
solution: |
  from datetime import datetime, UTC

  def hours_between(start, end):
      return (end.astimezone(UTC) - start.astimezone(UTC)).total_seconds() / 3600
check: |
  from datetime import datetime as _dt, timezone as _tz
  from zoneinfo import ZoneInfo as _Zone

  berlin = _Zone("Europe/Berlin")
  cases = [
      (_dt(2026, 3, 28, 12, 0, tzinfo=berlin), _dt(2026, 3, 29, 12, 0, tzinfo=berlin), 23.0, "весенний переход"),
      (_dt(2026, 10, 24, 12, 0, tzinfo=berlin), _dt(2026, 10, 25, 12, 0, tzinfo=berlin), 25.0, "осенний переход"),
      (_dt(2026, 1, 10, 12, 0, tzinfo=berlin), _dt(2026, 1, 11, 12, 0, tzinfo=berlin), 24.0, "обычный день"),
      (_dt(2026, 5, 14, 12, 0, tzinfo=_Zone("Europe/Moscow")), _dt(2026, 5, 14, 12, 0, tzinfo=_tz.utc), 3.0, "Москва и UTC"),
  ]
  for start, end, expected, label in cases:
      result = hours_between(start, end)
      assert result == expected, f"{label}: от {start} до {end} ожидали {expected} ч, получили {result!r}"
hints:
  - "У обеих дат один и тот же пояс. Как Python вычитает такие даты?"
  - "При одинаковом `tzinfo` вычитание не учитывает смену смещения. Переведите обе даты в UTC перед вычитанием."
  - "`(end.astimezone(UTC) - start.astimezone(UTC)).total_seconds() / 3600`."
explain: |
  Для дат с одним и тем же поясом Python вычитает показания часов: 12:00 − 12:00 через
  сутки = 24 часа. В UTC смещений нет, поэтому разность там — настоящая длительность:
  23 часа весной и 25 осенью.
```

```exercise
id: predict-dst-math
type: predict
title: Сутки весной
prompt: Что напечатает этот код?
code: |
  from datetime import datetime, timedelta, UTC
  from zoneinfo import ZoneInfo

  berlin = ZoneInfo("Europe/Berlin")
  before = datetime(2026, 3, 28, 12, 0, tzinfo=berlin)
  after = before + timedelta(days=1)
  print(after)
  print(after - before)
  print(after.astimezone(UTC) - before.astimezone(UTC))
  print(before + timedelta(hours=24) == after)
answer: |
  2026-03-29 12:00:00+02:00
  1 day, 0:00:00
  23:00:00
  True
explain: |
  Прибавление идёт по часам на стене: 12:00 субботы → 12:00 воскресенья, но смещение
  уже летнее, `+02:00`. Разность в одном поясе — «1 день», а в UTC видно, что прошло
  23 часа. `timedelta(hours=24)` равен `timedelta(days=1)`, поэтому даёт то же самое.
```

## Итог
- Смещение пояса зависит от даты; `ZoneInfo` знает правила перехода.
- `+ timedelta` к осведомлённой дате — по часам на стене: «то же время завтра».
- Реальная длительность и «ровно через N часов» — только через UTC.

# Прибавить месяц {#add-month}

## Зачем это
Абонемент в спортзал на месяц, ежемесячная подписка, «оплата до того же числа следующего
месяца». Кажется, что это `+ timedelta(days=30)`, но месяцы бывают от 28 до 31 дня.

## Как это устроено
`timedelta` не знает месяцев именно потому, что месяц — не фиксированное число дней.
Посмотрите, что даёт «30 дней»:

```python
from datetime import date, timedelta

print(date(2026, 1, 31) + timedelta(days=30))   # 2 марта, а не конец февраля
print(date(2026, 5, 14) + timedelta(days=30))   # 13 июня, а не 14
```

Правильно — менять номер месяца, а если в новом месяце нет такого числа, брать последний
день месяца. Сколько дней в месяце, подскажет `calendar.monthrange(год, месяц)`: он
возвращает пару (день недели первого числа, число дней).

```python
import calendar
from datetime import date

def add_one_month(d):
    year, month = (d.year + 1, 1) if d.month == 12 else (d.year, d.month + 1)
    last_day = calendar.monthrange(year, month)[1]
    return d.replace(year=year, month=month, day=min(d.day, last_day))

print(add_one_month(date(2026, 1, 31)))   # 28 февраля
print(add_one_month(date(2028, 1, 31)))   # 29 февраля: високосный год
print(add_one_month(date(2026, 12, 15)))  # 15 января следующего года
```

```vs
python: |
  import calendar
  from datetime import date

  start = date(2026, 1, 31)
  last = calendar.monthrange(2026, 2)[1]
  print(start.replace(month=2, day=min(start.day, last)))
js: |
  const d = new Date(2026, 0, 31);
  d.setMonth(d.getMonth() + 1);
  console.log(d); // 3 марта: «31 февраля» перетекло в март
note: |
  `setMonth` в JS молча переносит лишние дни в следующий месяц. В Python
  `replace(month=2)` для 31 января просто упадёт с `ValueError`, поэтому правило
  «последний день месяца» приходится задать явно. Это и хорошо: такое правило — решение
  бизнеса, а не случайность.
```

:::note Готовое решение
Популярная библиотека `python-dateutil` умеет это из коробки:
`date(2026, 1, 31) + relativedelta(months=1)` даёт 28 февраля. Её ставят через pip,
в стандартную библиотеку она не входит.
:::

````exercise
id: add-months
type: code
title: Абонемент на N месяцев
prompt: |
  Напишите `add_months(d, months)`: дата через `months` месяцев с тем же числом, а если
  такого числа в месяце нет — последний день месяца. `months` может быть больше 12
  и даже отрицательным.

  ```python
  add_months(date(2026, 1, 31), 1)    # date(2026, 2, 28)
  add_months(date(2026, 11, 30), 3)   # date(2027, 2, 28)
  add_months(date(2026, 3, 31), -1)   # date(2026, 2, 28)
  ```
starter: |
  import calendar
  from datetime import date, timedelta

  def add_months(d, months):
      return d + timedelta(days=30 * months)
solution: |
  import calendar
  from datetime import date, timedelta

  def add_months(d, months):
      year, month_index = divmod(d.year * 12 + (d.month - 1) + months, 12)
      month = month_index + 1
      last_day = calendar.monthrange(year, month)[1]
      return date(year, month, min(d.day, last_day))
check: |
  from datetime import date as _date

  cases = [
      (_date(2026, 1, 31), 1, _date(2026, 2, 28)),
      (_date(2028, 1, 31), 1, _date(2028, 2, 29)),
      (_date(2026, 5, 14), 1, _date(2026, 6, 14)),
      (_date(2026, 8, 31), 1, _date(2026, 9, 30)),
      (_date(2026, 11, 30), 3, _date(2027, 2, 28)),
      (_date(2026, 12, 15), 12, _date(2027, 12, 15)),
      (_date(2026, 1, 15), 25, _date(2028, 2, 15)),
      (_date(2026, 3, 31), -1, _date(2026, 2, 28)),
      (_date(2026, 1, 10), -1, _date(2025, 12, 10)),
      (_date(2026, 5, 14), 0, _date(2026, 5, 14)),
  ]
  for start, months, expected in cases:
      result = add_months(start, months)
      assert result == expected, f"add_months({start}, {months}): ожидали {expected}, получили {result!r}"
hints:
  - "Удобно перевести год и месяц в одно число — «сколько месяцев от нулевого года»: `d.year * 12 + (d.month - 1)`. К нему прибавить `months`, а потом разложить обратно."
  - "Обратно раскладывает `divmod(total, 12)` → `(год, месяц - 1)`; он правильно работает и для отрицательных чисел. Число дней в новом месяце — `calendar.monthrange(year, month)[1]`."
  - "`year, month_index = divmod(d.year * 12 + (d.month - 1) + months, 12)`, `month = month_index + 1`, затем `date(year, month, min(d.day, last_day))`."
explain: |
  Пересчёт «в месяцы от нулевого года» превращает переход через год в обычное сложение,
  а `divmod` раскладывает результат обратно — даже для отрицательных сдвигов. `min(d.day,
  last_day)` реализует правило «нет такого числа — последний день месяца», а
  `calendar.monthrange` сам учитывает високосные годы.
````

```exercise
id: predict-thirty-days
type: predict
title: Тридцать дней — не месяц
prompt: Что напечатает этот код?
code: |
  from datetime import date, timedelta

  start = date(2026, 1, 31)
  print(start + timedelta(days=30))
  print(start + timedelta(days=31))
  print(date(2026, 2, 1) + timedelta(days=30))
  try:
      print(date(2028, 2, 29).replace(year=2029))
  except ValueError:
      print("ValueError")
answer: |
  2026-03-02
  2026-03-03
  2026-03-03
  ValueError
explain: |
  В феврале 2026 года 28 дней, поэтому 30 и 31 день от 31 января уводят в март, а 30 дней
  от 1 февраля — тоже. И «прибавить год» к 29 февраля через `replace` не выйдет: в 2029 году
  такого дня нет. Календарная арифметика требует явных правил.
```

## Итог
- `timedelta(days=30)` — не месяц: месяцы бывают от 28 до 31 дня.
- «Прибавить месяц» — сменить месяц и взять `min(день, последний день месяца)`.
- Последний день месяца — `calendar.monthrange(год, месяц)[1]`; готовое решение — `dateutil.relativedelta`.

# Босс главы: расписание онлайн-школы {#boss}

Соберём всё вместе: разбор ISO-строк, часовые пояса, дни недели, номера недель и группировку.

````exercise
id: boss-schedule
type: code
boss: true
title: Расписание онлайн-школы
prompt: |
  Онлайн-школа хранит время занятий в UTC строками ISO: `"2026-05-10T20:30:00Z"` или
  `"2026-05-12T09:00:00+00:00"`. Ученики живут в разных поясах, и расписание им нужно
  показывать по местному времени. Курс начинается в день `course_start` (это дата по
  календарю ученика).

  Напишите:

  1. `local_time(iso_utc, tz_name)` — осведомлённый `datetime` занятия в поясе ученика.
  2. `label(iso_utc, tz_name)` — строка вида `"вс 10.05 23:30"`: день недели из списка
     `WEEKDAYS`, затем день и месяц, затем время — всё по местному времени.
  3. `course_week(course_start, iso_utc, tz_name)` — номер недели курса (с 1) по
     **местной** дате занятия: неделя 1 — первые 7 дней начиная с `course_start`.
     Для занятий до начала курса формула даст 0 или меньше — это нормально.
  4. `by_week(lessons, tz_name, course_start)` — словарь «номер недели → список подписей
     `label`», занятия внутри недели — в хронологическом порядке (список `lessons` может
     быть не упорядочен).

  ```python
  label("2026-05-10T20:30:00Z", "Europe/Moscow")      # 'вс 10.05 23:30'
  label("2026-05-10T20:30:00Z", "Asia/Vladivostok")   # 'пн 11.05 06:30'
  ```
starter: |
  from datetime import date, datetime
  from zoneinfo import ZoneInfo

  WEEKDAYS = ["пн", "вт", "ср", "чт", "пт", "сб", "вс"]


  def local_time(iso_utc, tz_name):
      ...


  def label(iso_utc, tz_name):
      ...


  def course_week(course_start, iso_utc, tz_name):
      ...


  def by_week(lessons, tz_name, course_start):
      ...
solution: |
  from datetime import date, datetime
  from zoneinfo import ZoneInfo

  WEEKDAYS = ["пн", "вт", "ср", "чт", "пт", "сб", "вс"]


  def local_time(iso_utc, tz_name):
      return datetime.fromisoformat(iso_utc).astimezone(ZoneInfo(tz_name))


  def label(iso_utc, tz_name):
      local = local_time(iso_utc, tz_name)
      return f"{WEEKDAYS[local.weekday()]} {local:%d.%m %H:%M}"


  def course_week(course_start, iso_utc, tz_name):
      local_day = local_time(iso_utc, tz_name).date()
      return (local_day - course_start).days // 7 + 1


  def by_week(lessons, tz_name, course_start):
      result = {}
      for iso_utc in sorted(lessons, key=lambda s: datetime.fromisoformat(s)):
          week = course_week(course_start, iso_utc, tz_name)
          result.setdefault(week, []).append(label(iso_utc, tz_name))
      return result
check: |
  from datetime import date as _date, datetime as _dt, timedelta as _td, timezone as _tz

  moment = local_time("2026-05-10T20:30:00Z", "Asia/Vladivostok")
  assert isinstance(moment, _dt) and moment.tzinfo is not None, f"local_time должна вернуть осведомлённый datetime, получили {moment!r}"
  assert moment == _dt(2026, 5, 10, 20, 30, tzinfo=_tz.utc), "local_time должна сохранить момент, меняя только пояс"
  assert moment.utcoffset() == _td(hours=10), f"Владивосток — UTC+10, а смещение {moment.utcoffset()}"

  for iso, tz, expected in [
      ("2026-05-10T20:30:00Z", "Europe/Moscow", "вс 10.05 23:30"),
      ("2026-05-10T20:30:00Z", "Asia/Vladivostok", "пн 11.05 06:30"),
      ("2026-05-12T09:00:00+00:00", "Europe/Kaliningrad", "вт 12.05 11:00"),
      ("2026-03-28T08:00:00Z", "Europe/Berlin", "сб 28.03 09:00"),
      ("2026-03-29T08:00:00Z", "Europe/Berlin", "вс 29.03 10:00"),
  ]:
      result = label(iso, tz)
      assert result == expected, f"label({iso!r}, {tz!r}): ожидали {expected!r}, получили {result!r}"

  start = _date(2026, 5, 4)
  for iso, tz, expected in [
      ("2026-05-05T15:00:00Z", "Europe/Moscow", 1),
      ("2026-05-10T20:30:00Z", "Europe/Moscow", 1),
      ("2026-05-10T20:30:00Z", "Asia/Vladivostok", 2),
      ("2026-05-03T20:30:00Z", "Europe/Moscow", 0),
      ("2026-05-03T20:30:00Z", "Asia/Vladivostok", 1),
  ]:
      result = course_week(start, iso, tz)
      assert result == expected, f"course_week({start}, {iso!r}, {tz!r}): ожидали {expected}, получили {result!r} — считайте по местной дате"

  lessons = ["2026-05-12T09:00:00+00:00", "2026-05-05T15:00:00Z", "2026-05-10T20:30:00Z"]
  result = by_week(lessons, "Europe/Moscow", start)
  expected = {1: ["вт 05.05 18:00", "вс 10.05 23:30"], 2: ["вт 12.05 12:00"]}
  assert result == expected, f"by_week для Москвы: ожидали {expected}, получили {result}"
  result = by_week(lessons, "Asia/Vladivostok", start)
  expected = {1: ["ср 06.05 01:00"], 2: ["пн 11.05 06:30", "вт 12.05 19:00"]}
  assert result == expected, f"by_week для Владивостока: ожидали {expected}, получили {result}"
  assert by_week([], "Europe/Moscow", start) == {}, "Для пустого списка занятий ожидали {}"
hints:
  - "Всё начинается с `local_time`: `datetime.fromisoformat(iso_utc)` даёт осведомлённую дату в UTC (Python 3.11+ понимает и `Z`), а `astimezone(ZoneInfo(tz_name))` переводит её в пояс ученика. Остальные функции стройте поверх неё."
  - "`label`: день недели — `WEEKDAYS[local.weekday()]`, остальное — формат `%d.%m %H:%M`. `course_week`: возьмите `.date()` у местного времени и примените формулу `(день - старт).days // 7 + 1`."
  - "`by_week`: переберите `sorted(lessons, key=lambda s: datetime.fromisoformat(s))` и складывайте подписи в словарь через `result.setdefault(week, []).append(label(...))`."
explain: |
  Всё держится на одном правиле: момент хранится в UTC, а всё «человеческое» — день недели,
  дата, номер недели — вычисляется после перевода в пояс ученика. Поэтому одно и то же
  воскресное занятие в Москве попадает в первую неделю, а во Владивостоке — уже в
  понедельник второй недели. `ZoneInfo` сам учитывает летнее время в Берлине, а сортировка
  по `fromisoformat` упорядочивает занятия как моменты, а не как строки.
````
