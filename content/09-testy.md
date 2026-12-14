---
id: tests
number: 9
title: Тесты
summary: pytest вместо Jest — тесты-функции, параметризация, фикстуры, моки, время и проверка «а ловит ли мой тест поломку».
part: course
---

В JavaScript вы, скорее всего, писали тесты на Jest или Vitest. В Python
стандарт де-факто — **pytest**. Идеи те же самые, а синтаксиса заметно меньше:
тест — это обычная функция, проверка — обычный `assert`.

В этой главе задачи устроены необычно: вы пишете тесты, а тренажёр запускает
их дважды — на правильной функции (тесты должны пройти) и на специально
сломанной (тесты должны упасть). Так проверяется главное свойство теста:
он ловит ошибки.

# Первый тест: функция и assert {#first-test}

## Зачем это
Тест — код, который проверяет ваш код. Поменяли функцию — за секунду узнали,
не сломалось ли что-то рядом. В Django-проекте тесты — главная страховка
при доработках и обновлениях.

## Как это устроено
В стандартной библиотеке Python есть модуль `unittest` (тесты-классы в стиле
Java), но почти все проекты пишут тесты на **pytest** — его ставят отдельно:
`pip install pytest`. Обычно функцию держат в одном файле, а тесты — в другом:

```python static
# library.py
def fine(days_late):
    """Штраф за просрочку: 10 рублей в день, но не больше 300."""
    return min(days_late * 10, 300)
```

```python static
# test_library.py
from library import fine


def test_no_delay():
    assert fine(0) == 0


def test_cap():
    assert fine(100) == 300
```

Тест — функция, имя которой начинается с `test_`. Внутри — `assert условие`:
если условие ложно, Python бросает `AssertionError`, и pytest помечает тест
упавшим. Никакой магии: тест можно вызвать и руками.

```python
def fine(days_late):
    return min(days_late * 10, 300)


def test_cap():
    assert fine(100) == 300


test_cap()  # ничего не случилось — значит, assert прошёл
print("test_cap прошёл")
```

```python error
assert 2 + 2 == 5, "Ожидали 5"
```

```vs
python: |
  def fine(days_late):
      return min(days_late * 10, 300)


  def test_cap():
      assert fine(100) == 300
js: |
  import { test, expect } from "vitest";
  import { fine } from "./library";

  test("штраф не больше 300", () => {
    expect(fine(100)).toBe(300);
  });
note: |
  В pytest нет обёртки test() и нет матчеров expect(): описание теста — это имя
  функции, а проверка — обычное сравнение. pytest переписывает assert при
  загрузке файла и в отчёте сам покажет, что с чем сравнивалось.
```

Вместо набора матчеров — обычные операторы Python:

| Jest / Vitest | pytest |
|---|---|
| `expect(a).toBe(b)` | `assert a == b` |
| `expect(obj).toEqual({...})` | `assert obj == {...}` |
| `expect(x).toBeTruthy()` | `assert x` |
| `expect(x).toBeNull()` | `assert x is None` |
| `expect(list).toContain(v)` | `assert v in list` |
| `expect(0.1 + 0.2).toBeCloseTo(0.3)` | `assert 0.1 + 0.2 == pytest.approx(0.3)` |

**Как pytest находит тесты.** Запускаете в терминале `pytest` — он обходит
папки проекта и берёт файлы `test_*.py` и `*_test.py`, в них — функции
`test_*` (и методы `test_*` в классах `Test*`). Регистрировать тесты не нужно:
важны только имена.

:::trap Ловушка для JS-разработчика
`==` в Python сравнивает списки и словари по содержимому — как `toEqual`,
а не как `===`. `assert [1, 2] == [1, 2]` проходит. Чтобы проверить, что это
один и тот же объект, есть `is`.
:::

:::trap Скобки вокруг assert
`assert (fine(3) == 31, "штраф за 3 дня")` проходит всегда: в скобках
кортеж из двух элементов, а непустой кортеж — истина. Python выдаст лишь
предупреждение. Пишите без скобок: `assert fine(3) == 31, "штраф за 3 дня"`.
:::

```exercise
id: quiz-discovery
type: quiz
prompt: |
  Вы запускаете `pytest` в папке проекта. Какие функции он найдёт и запустит?
options:
  - "Файл `test_books.py`, функция `test_search`"
  - "Файл `books_test.py`, функция `test_search`"
  - "Файл `books.py`, функция `test_search`"
  - "Файл `test_books.py`, функция `check_search`"
answer: [0, 1]
explain: |
  По умолчанию pytest смотрит только в файлы `test_*.py` и `*_test.py`
  и запускает в них функции, чьё имя начинается с `test`. Функция в обычном
  `books.py` и функция `check_search` для него не тесты.
```

```exercise
id: first-tests
type: code
title: Первые тесты
packages: [pytest]
prompt: |
  Функция `short_title` укорачивает длинное название для карточки книги.
  Напишите для неё минимум два теста:

  - короткое название (например, `"Дюна"`) возвращается без изменений;
  - длинное название обрезается до 10 символов, и в конце появляется `…`.

  Тренажёр запустит ваши тесты на правильной функции, а потом — на двух
  сломанных версиях. На сломанных тесты должны упасть.
starter: |
  def short_title(title, limit=10):
      """Обрезает длинное название для карточки книги."""
      if len(title) <= limit:
          return title
      return title[:limit] + "…"


  def test_short_title_unchanged():
      ...


  def test_long_title_is_cut():
      ...
solution: |
  def short_title(title, limit=10):
      """Обрезает длинное название для карточки книги."""
      if len(title) <= limit:
          return title
      return title[:limit] + "…"


  def test_short_title_unchanged():
      assert short_title("Дюна") == "Дюна"


  def test_long_title_is_cut():
      assert short_title("Мастер и Маргарита") == "Мастер и М…"
check: |
  import re
  code, out = run_pytest(SOURCE)
  assert code != 5, "pytest не нашёл ни одного теста: имена функций должны начинаться с test_."
  assert code == 0, "На правильной функции тесты должны проходить. Вывод pytest:\n" + out[-1500:]
  passed = re.search(r"(\d+) passed", out)
  assert passed and int(passed.group(1)) >= 2, "Нужно минимум два теста."
  mutants = [
      ("функция никогда не обрезает название", "def short_title(title, limit=10):\n    return title\n"),
      ("функция добавляет «…» даже к короткому названию", "def short_title(title, limit=10):\n    return title[:limit] + '…'\n"),
  ]
  for what, broken in mutants:
      code, out = run_pytest(SOURCE + "\n\n" + broken)
      assert code == 1, f"Тесты не заметили поломку: {what}. Проверьте, что в каждом тесте есть assert с ожидаемым значением."
hints:
  - "Внутри теста вызовите функцию и сравните результат с ожидаемым через `assert`."
  - "«Мастер и Маргарита»: первые 10 символов — «Мастер и М», плюс «…»."
  - "`assert short_title(\"Дюна\") == \"Дюна\"` — первый тест готов. Второй: `assert short_title(\"Мастер и Маргарита\") == \"Мастер и М…\"`."
explain: |
  Тест — функция `test_…` с `assert`. Первый тест ловит версию, которая всегда
  добавляет «…», второй — версию, которая ничего не обрезает. Вместе они
  описывают поведение функции целиком.
```

## Итог
- Тест в pytest — функция `test_…` в файле `test_….py`, проверка — обычный `assert`.
- Вместо `expect(...).toBe()` — операторы Python: `==`, `in`, `is None`.
- `==` сравнивает списки и словари по содержимому.
- Не берите assert в скобки: кортеж всегда истинен.

# Запуск pytest и чтение вывода {#run}

## Зачем это
Упавший тест полезен, только если быстро понять, что сломалось. pytest
печатает подробный отчёт — научимся его читать.

## Как это устроено
Основные варианты запуска:

```bash
pytest                                  # все тесты проекта
pytest -v                               # по строке на каждый тест
pytest tests/test_fines.py              # один файл
pytest tests/test_fines.py::test_cap    # один тест
pytest -k cap                           # тесты, в имени которых есть «cap»
pytest -x                               # остановиться на первом падении
```

Когда всё хорошо, каждый прошедший тест — точка:

```text
============================= test session starts ==============================
platform linux -- Python 3.14.2, pytest-9.0.2, pluggy-1.6.0
rootdir: /home/user/library
collected 3 items

test_fines.py ...                                                        [100%]

============================== 3 passed in 0.04s ===============================
```

Теперь сломаем функцию: пусть потолок штрафа случайно стал 200.

```text
test_fines.py ..F                                                        [100%]

=================================== FAILURES ===================================
___________________________________ test_cap ___________________________________

    def test_cap():
>       assert fine(100) == 300
E       assert 200 == 300
E        +  where 200 = fine(100)

test_fines.py:16: AssertionError
=========================== short test summary info ============================
FAILED test_fines.py::test_cap - assert 200 == 300
========================= 1 failed, 2 passed in 0.55s ==========================
```

```walk
- code: "test_fines.py ..F"
  note: Две точки — два теста прошли, F (failed) — третий упал (assert или любое исключение в самом тесте). Буква E (error) означала бы сбой не в тесте, а в его подготовке — например, в фикстуре.
- code: "___ test_cap ___"
  note: Заголовок — имя упавшего теста. Ниже pytest показывает его код.
- code: ">       assert fine(100) == 300"
  note: Стрелка > — строка, на которой тест упал.
- code: |
    E       assert 200 == 300
    E        +  where 200 = fine(100)
  note: Строки с E — объяснение. Слева то, что получилось (fine(100) вернула 200), справа то, что ждали (300).
- code: "test_fines.py:16: AssertionError"
  note: Файл и номер строки — можно сразу открыть в редакторе.
- code: "FAILED test_fines.py::test_cap - assert 200 == 300"
  note: Краткая сводка в конце. Адрес test_fines.py::test_cap можно передать pytest, чтобы перезапустить только этот тест.
```

Списки и словари pytest сравнивает подробно и сам показывает разницу:

```text
E       AssertionError: assert {'title': 'Дю... 'year': 1965} == {'title': 'Дю... 'year': 1966}
E         Omitting 1 identical items, use -vv to show
E         Differing items:
E         {'year': 1965} != {'year': 1966}
```

```vs
python: |
  def fine(days_late):
      return min(days_late * 10, 300)


  def test_cap():
      assert fine(100) == 300, "потолок штрафа — 300 рублей"
js: |
  test("штраф не больше 300", () => {
    expect(fine(100), "потолок штрафа — 300 рублей").toBe(300);
  });
note: |
  Сообщение после запятой в assert — как второй аргумент expect в Vitest.
  Оно нужно реже, чем в JS: pytest и так показывает обе стороны сравнения.
  Пишите его, когда из выражения неочевидно, что именно проверяется.
```

pytest завершается с **кодом выхода**: `0` — всё прошло, `1` — есть упавшие
тесты, `2` — запуск прервался (например, синтаксическая ошибка в файле
тестов), `5` — не найдено ни одного теста. По этому коду CI понимает, можно ли
выкатывать изменения, — как с `npm test`.

```exercise
id: order-pytest-run
type: order
prompt: Расставьте по порядку, что делает pytest после команды `pytest`.
items:
  - Обходит папки и находит файлы test_*.py
  - Импортирует каждый найденный файл
  - Собирает функции, чьи имена начинаются с test_
  - Вызывает тесты по очереди и ловит AssertionError и другие исключения
  - Печатает строку из точек и F, затем подробности упавших тестов
  - Завершается с кодом 0, если всё прошло, или 1, если что-то упало
explain: |
  Сначала поиск и сбор (collect), потом запуск, потом отчёт. Поэтому
  синтаксическая ошибка в файле тестов ломает запуск ещё на этапе сбора:
  pytest не может импортировать файл.
```

````exercise
id: quiz-report
type: quiz
prompt: |
  В отчёте pytest написано:

  ```text
  >       assert fine(3) == 30
  E       assert 300 == 30
  E        +  where 300 = fine(3)
  ```

  Что это значит?
options:
  - "`fine(3)` вернула 300, а тест ждал 30"
  - "`fine(3)` вернула 30, а тест ждал 300"
  - "pytest не смог вызвать `fine`"
  - Тест написан неправильно, его нужно удалить
answer: 0
explain: |
  pytest подставляет в assert настоящие значения: слева — то, что получилось
  (`where 300 = fine(3)`), справа — ожидаемое. Значит, ошибка в функции,
  а тест сделал свою работу.
````

````exercise
id: fix-by-report
type: fix
title: Почините функцию по отчёту
packages: [pytest]
prompt: |
  Тесты для `fine` падают. pytest пишет:

  ```text
  FAILED test_lab.py::test_three_days - assert 300 == 30
  ```

  Прочитайте отчёт, найдите ошибку в функции `fine` и исправьте её.
  Тесты не меняйте — они верные.
starter: |
  def fine(days_late):
      """10 рублей за каждый день просрочки, но не больше 300. Без просрочки — 0."""
      if days_late <= 0:
          return 0
      return max(days_late * 10, 300)


  def test_no_delay():
      assert fine(0) == 0


  def test_early_return():
      assert fine(-2) == 0


  def test_three_days():
      assert fine(3) == 30


  def test_cap():
      assert fine(100) == 300
solution: |
  def fine(days_late):
      """10 рублей за каждый день просрочки, но не больше 300. Без просрочки — 0."""
      if days_late <= 0:
          return 0
      return min(days_late * 10, 300)


  def test_no_delay():
      assert fine(0) == 0


  def test_early_return():
      assert fine(-2) == 0


  def test_three_days():
      assert fine(3) == 30


  def test_cap():
      assert fine(100) == 300
check: |
  import re
  assert SOURCE.count("def test_") >= 4, "Тесты удалять не нужно — исправьте функцию fine."
  code, out = run_pytest(SOURCE)
  assert code == 0, "Тесты всё ещё падают. Вывод pytest:\n" + out[-1500:]
  passed = re.search(r"(\d+) passed", out)
  assert passed and int(passed.group(1)) >= 4, "Должны пройти все четыре теста."
  for days, expected in [(5, 50), (29, 290), (30, 300), (31, 300), (1, 10)]:
      result = fine(days)
      assert result == expected, f"fine({days}): ожидали {expected}, получили {result!r}"
hints:
  - "В отчёте: `fine(3)` вернула 300. Что в функции может превратить 30 в 300?"
  - "`max(30, 300)` — это 300. Нам нужно меньшее из двух чисел."
  - "Замените `max` на `min`: `return min(days_late * 10, 300)`."
explain: |
  `max` выбирал большее из двух чисел, поэтому штраф всегда был не меньше
  300. Потолок задаётся через `min`: меньшее из «10 рублей × дни» и 300.
  Отчёт pytest указал и тест, и настоящее значение — этого хватило,
  чтобы найти ошибку.
````

## Итог
- `pytest -v`, `pytest файл::тест`, `-k`, `-x` — запуск всех, одного или части тестов.
- Точка — прошёл, `F` — тест упал, `E` — сбой в подготовке теста (например, в фикстуре).
- В строках `E` слева получившееся значение, справа ожидаемое.
- Код выхода 0 — всё хорошо; на нём держится CI.

# Ожидаем ошибку: pytest.raises {#raises}

## Зачем это
Часто правильное поведение — отказать: нельзя выдать книгу, которой нет,
нельзя посчитать штраф по кривым данным. Это тоже нужно проверять.

## Как это устроено
`pytest.raises` — контекстный менеджер (помните `with` и `__enter__`/`__exit__`). Тест
проходит, только если код внутри `with` бросил исключение нужного типа.

```python static
import pytest
from library import take_copy


def test_cannot_take_when_none_left():
    with pytest.raises(ValueError, match="выданы"):
        take_copy(0)


def test_error_text():
    with pytest.raises(ValueError) as exc_info:
        take_copy(0)
    assert str(exc_info.value) == "Все экземпляры выданы"
```

- `match="выданы"` — регулярное выражение, которое ищется в тексте ошибки.
- `as exc_info` — после блока `exc_info.value` хранит само исключение.
- Если исключения не было, pytest роняет тест с сообщением `DID NOT RAISE`.

```vs
python: |
  # static
  def test_cannot_take_when_none_left():
      with pytest.raises(ValueError, match="выданы"):
          take_copy(0)
js: |
  test("нельзя взять, когда всё выдано", () => {
    expect(() => takeCopy(0)).toThrow("выданы");
  });
note: |
  В Jest код оборачивают в стрелочную функцию, иначе исключение вылетит
  раньше, чем expect успеет его поймать. В Python ту же роль играет блок with:
  pytest.raises ловит всё, что случилось внутри.
```

:::trap После ошибки строки не выполняются
Внутри `with pytest.raises(...)` держите только вызов, который должен упасть.
Всё, что ниже него в блоке, не выполнится: исключение уже вылетело.

```python static
with pytest.raises(ValueError):
    take_copy(0)
    assert copies == 0   # эта строка никогда не запустится
```
:::

:::trap match — это регулярное выражение
`match` работает как `re.search`, а не как поиск подстроки. Точка, скобки
и `?` в нём — спецсимволы. Если ищете текст как есть, оберните его:
`match=re.escape("Нет книги (id=5).")`.
:::

Не ловите слишком широко: `pytest.raises(Exception)` пройдёт и от опечатки
в имени переменной (`NameError` — тоже `Exception`). Указывайте конкретный тип.

```exercise
id: predict-raises
type: predict
packages: [pytest]
prompt: Что напечатает этот код? pytest.raises можно использовать и вне теста.
code: |
  import pytest


  def take_copy(copies_left):
      if copies_left == 0:
          raise ValueError("Все экземпляры выданы")
      return copies_left - 1


  with pytest.raises(ValueError) as exc_info:
      take_copy(0)
  print(exc_info.value)

  try:
      with pytest.raises(ValueError):
          take_copy(2)
  except BaseException as error:
      print(type(error).__name__, error)
answer: |
  Все экземпляры выданы
  Failed DID NOT RAISE <class 'ValueError'>
explain: |
  В первом блоке исключение было — pytest.raises его поймал и сохранил
  в `exc_info.value`. Во втором `take_copy(2)` спокойно вернула 1, и
  pytest.raises сам бросил `Failed: DID NOT RAISE`. Именно так тест и падает,
  когда ожидаемой ошибки не случилось.
```

```exercise
id: test-take-copy
type: code
title: Тесты для отказа
packages: [pytest]
prompt: |
  Функция `take_copy(copies_left)` выдаёт один экземпляр книги и возвращает,
  сколько осталось. Напишите тесты:

  - из 3 экземпляров после выдачи остаётся 2;
  - при `0` функция бросает `ValueError` с текстом, где есть слово «выданы»
    (проверьте текст через `match`);
  - при отрицательном числе функция бросает `ValueError`.

  Тренажёр проверит тесты на нескольких сломанных версиях функции.
starter: |
  import pytest


  def take_copy(copies_left):
      """Выдаёт один экземпляр книги и возвращает, сколько осталось."""
      if copies_left < 0:
          raise ValueError("Число экземпляров не может быть отрицательным")
      if copies_left == 0:
          raise ValueError("Все экземпляры выданы")
      return copies_left - 1


  def test_take_one():
      ...


  def test_none_left():
      ...


  def test_negative():
      ...
solution: |
  import pytest


  def take_copy(copies_left):
      """Выдаёт один экземпляр книги и возвращает, сколько осталось."""
      if copies_left < 0:
          raise ValueError("Число экземпляров не может быть отрицательным")
      if copies_left == 0:
          raise ValueError("Все экземпляры выданы")
      return copies_left - 1


  def test_take_one():
      assert take_copy(3) == 2


  def test_none_left():
      with pytest.raises(ValueError, match="выданы"):
          take_copy(0)


  def test_negative():
      with pytest.raises(ValueError):
          take_copy(-1)
check: |
  assert "pytest.raises" in SOURCE, "Ошибки проверяйте через with pytest.raises(...)."
  assert "match=" in SOURCE, "Текст ошибки для нуля проверьте через match=\"выданы\"."
  code, out = run_pytest(SOURCE)
  assert code != 5, "pytest не нашёл ни одного теста: имена функций должны начинаться с test_."
  assert code == 0, "На правильной функции тесты должны проходить. Вывод pytest:\n" + out[-1500:]
  mutants = [
      ("функция не уменьшает число экземпляров",
       "def take_copy(copies_left):\n    if copies_left <= 0:\n        raise ValueError('Все экземпляры выданы')\n    return copies_left\n"),
      ("при нуле функция возвращает -1 вместо ошибки",
       "def take_copy(copies_left):\n    if copies_left < 0:\n        raise ValueError('Число экземпляров не может быть отрицательным')\n    return copies_left - 1\n"),
      ("при нуле функция бросает ошибку с другим текстом",
       "def take_copy(copies_left):\n    if copies_left <= 0:\n        raise ValueError('Число экземпляров не может быть отрицательным')\n    return copies_left - 1\n"),
      ("при отрицательном числе функция не бросает ошибку",
       "def take_copy(copies_left):\n    if copies_left == 0:\n        raise ValueError('Все экземпляры выданы')\n    return copies_left - 1\n"),
  ]
  for what, broken in mutants:
      code, out = run_pytest(SOURCE + "\n\n" + broken)
      assert code == 1, f"Тесты не заметили поломку: {what}."
hints:
  - "Обычный случай — простой `assert`. Для ошибок нужен блок `with pytest.raises(ValueError):`."
  - "Текст проверяется параметром `match`: `pytest.raises(ValueError, match=\"выданы\")`."
  - "`def test_none_left():` / `with pytest.raises(ValueError, match=\"выданы\"):` / `take_copy(0)` — и так же для `take_copy(-1)`, там `match` не обязателен."
explain: |
  Каждый тест закрывает свою ветку функции: обычную выдачу, пустую полку
  и неверные данные. `match` нужен, чтобы отличить «все выданы» от другой
  `ValueError`: без него тест пропустил бы версию с не тем сообщением.
```

## Итог
- `with pytest.raises(Тип):` — тест проходит, только если внутри было исключение этого типа.
- `match=` ищет регулярное выражение в тексте ошибки, `as exc_info` даёт само исключение.
- В блоке `with` — только вызов, который должен упасть.
- Ловите конкретный тип, а не `Exception`.

# Параметризация {#parametrize}

## Зачем это
Одну и ту же проверку часто нужно прогнать на десятке входов. Копировать
десять почти одинаковых функций не нужно.

## Как это устроено
Декоратор `@pytest.mark.parametrize` (с декораторами вы уже знакомы) получает
имена параметров одной строкой через запятую и список наборов значений.
Каждый набор превращается в отдельный тест.

```python static
import pytest
from library import fine


@pytest.mark.parametrize("days, expected", [
    (0, 0),
    (3, 30),
    (30, 300),
    (100, 300),
])
def test_fine(days, expected):
    assert fine(days) == expected
```

```text
test_fines.py::test_fine[0-0] PASSED                                     [ 25%]
test_fines.py::test_fine[3-30] PASSED                                    [ 50%]
test_fines.py::test_fine[30-300] PASSED                                  [ 75%]
test_fines.py::test_fine[100-300] PASSED                                 [100%]
```

В квадратных скобках — id набора, собранный из значений. Упадёт один набор —
остальные всё равно выполнятся, и в отчёте будет видно, какой именно сломался.
Свои имена задают через `ids=[...]` или `pytest.param(3, 30, id="три дня")`.

```vs
python: |
  # static
  @pytest.mark.parametrize("days, expected", [
      (0, 0),
      (3, 30),
      (100, 300),
  ])
  def test_fine(days, expected):
      assert fine(days) == expected
js: |
  test.each([
    [0, 0],
    [3, 30],
    [100, 300],
  ])("fine(%i) = %i", (days, expected) => {
    expect(fine(days)).toBe(expected);
  });
note: |
  Идея та же, что у test.each. Разница в том, как значения попадают в тест:
  pytest раскладывает каждый кортеж по параметрам функции по именам из
  первой строки, поэтому имена в строке и в def должны совпадать.
```

:::trap Один параметр — без кортежей
Если параметр один, список состоит из самих значений:
`@pytest.mark.parametrize("title", ["", "   "])`. А если всё же пишете
кортеж из одного элемента, нужна запятая: `("Дюна",)` — без неё скобки
ничего не значат.
:::

Можно поставить два декоратора подряд — pytest переберёт все сочетания
(3 значения × 2 значения = 6 тестов).

```exercise
id: fill-parametrize
type: fill
title: Нормализация тегов
packages: [pytest]
prompt: |
  Функция `normalize_tag` приводит тег к единому виду: нижний регистр,
  без лишних пробелов, слова через дефис. Заполните пропуски `___`, чтобы
  параметризованный тест проверил все три случая.
starter: |
  import pytest


  def normalize_tag(name):
      return "-".join(name.lower().split())


  @pytest.mark.parametrize(___, [
      ("Фантастика", "фантастика"),
      ("  Детектив  ", "детектив"),
      ("Научная   Фантастика", "научная-фантастика"),
  ])
  def test_normalize_tag(___):
      assert normalize_tag(raw) == ___
solution: |
  import pytest


  def normalize_tag(name):
      return "-".join(name.lower().split())


  @pytest.mark.parametrize("raw, expected", [
      ("Фантастика", "фантастика"),
      ("  Детектив  ", "детектив"),
      ("Научная   Фантастика", "научная-фантастика"),
  ])
  def test_normalize_tag(raw, expected):
      assert normalize_tag(raw) == expected
check: |
  import re
  code, out = run_pytest(SOURCE)
  assert code == 0, "Тесты не проходят. Вывод pytest:\n" + out[-1500:]
  passed = re.search(r"(\d+) passed", out)
  assert passed and int(passed.group(1)) == 3, "Должно получиться ровно три теста — по одному на набор."
  code, out = run_pytest(SOURCE + "\n\ndef normalize_tag(name):\n    return name.strip()\n")
  assert code == 1, "Тест не заметил поломку: функция перестала приводить тег к нижнему регистру."
hints:
  - "Первый аргумент `parametrize` — строка с именами параметров через запятую."
  - "Имена в строке и параметры функции должны совпадать. В `assert` уже используется `raw`."
  - "`\"raw, expected\"` в декораторе, `def test_normalize_tag(raw, expected):`, справа в `assert` — `expected`."
explain: |
  pytest берёт каждый кортеж и раскладывает его по именам из строки
  `"raw, expected"`: получается три отдельных теста с параметрами
  `raw` и `expected`.
```

```exercise
id: param-boundaries
type: code
title: Границы диапазонов
packages: [pytest]
prompt: |
  Функция `book_size(pages)` делит книги по объёму: меньше 100 страниц —
  «короткая», от 100 до 399 — «средняя», от 400 — «длинная».

  Напишите **один** параметризованный тест минимум на 4 набора. Тренажёр
  проверит его на версиях функции, которые ошибаются ровно на границе.
starter: |
  import pytest


  def book_size(pages):
      if pages < 100:
          return "короткая"
      if pages < 400:
          return "средняя"
      return "длинная"


  def test_book_size():
      ...
solution: |
  import pytest


  def book_size(pages):
      if pages < 100:
          return "короткая"
      if pages < 400:
          return "средняя"
      return "длинная"


  @pytest.mark.parametrize("pages, expected", [
      (99, "короткая"),
      (100, "средняя"),
      (399, "средняя"),
      (400, "длинная"),
  ])
  def test_book_size(pages, expected):
      assert book_size(pages) == expected
check: |
  import re
  assert "parametrize" in SOURCE, "Используйте @pytest.mark.parametrize."
  code, out = run_pytest(SOURCE)
  assert code != 5, "pytest не нашёл ни одного теста: имя функции должно начинаться с test_."
  assert code == 0, "На правильной функции тесты должны проходить. Вывод pytest:\n" + out[-1500:]
  passed = re.search(r"(\d+) passed", out)
  assert passed and int(passed.group(1)) >= 4, "Нужно минимум четыре набора значений."
  mutants = [
      ("книга ровно на 100 страниц считается короткой",
       "def book_size(pages):\n    if pages <= 100:\n        return 'короткая'\n    if pages < 400:\n        return 'средняя'\n    return 'длинная'\n"),
      ("книга ровно на 400 страниц считается средней",
       "def book_size(pages):\n    if pages < 100:\n        return 'короткая'\n    if pages <= 400:\n        return 'средняя'\n    return 'длинная'\n"),
      ("длинные книги считаются средними",
       "def book_size(pages):\n    if pages < 100:\n        return 'короткая'\n    return 'средняя'\n"),
  ]
  for what, broken in mutants:
      code, out = run_pytest(SOURCE + "\n\n" + broken)
      assert code == 1, f"Тест не заметил поломку: {what}. Добавьте значения на самих границах."
hints:
  - "Ошибки чаще всего прячутся на границах. Какие числа стоят ровно на границах диапазонов?"
  - "Проверьте 99 и 100, а также 399 и 400 — по паре чисел с каждой стороны границы."
  - "`@pytest.mark.parametrize(\"pages, expected\", [(99, \"короткая\"), (100, \"средняя\"), (399, \"средняя\"), (400, \"длинная\")])`, а в теле теста — `assert book_size(pages) == expected`."
explain: |
  Ошибки вида `<` вместо `<=` проявляются только на самой границе. Пара
  значений по обе стороны каждой границы (99/100 и 399/400) ловит их все,
  а параметризация делает такой набор коротким.
```

## Итог
- `@pytest.mark.parametrize("a, b", [(…), (…)])` — один тест на много наборов данных.
- Каждый набор — отдельный тест со своим id в отчёте.
- Имена в строке совпадают с параметрами функции; один параметр — список без кортежей.
- Проверяйте границы: значение на границе и рядом с ней.

# Фикстуры и conftest.py {#fixtures}

## Зачем это
Многим тестам нужна одна и та же подготовка: библиотека с книгами,
пользователь, временная папка. Фикстура (fixture) готовит её и раздаёт тестам.

## Как это устроено
Фикстура — функция с декоратором `@pytest.fixture`. Тест получает её
результат, просто назвав параметр так же, как фикстуру:

```python static
import pytest
from library import Library


@pytest.fixture
def library():
    lib = Library()
    lib.add("Дюна", copies=2)
    return lib


def test_take(library):          # pytest увидел параметр library
    library.take("Дюна")         # и подставил результат фикстуры
    assert library.available("Дюна") == 1


def test_untouched(library):     # здесь — новая библиотека, снова 2 экземпляра
    assert library.available("Дюна") == 2
```

```vs
python: |
  # static
  @pytest.fixture
  def library():
      lib = Library()
      lib.add("Дюна", copies=2)
      return lib


  def test_take(library):
      library.take("Дюна")
      assert library.available("Дюна") == 1
js: |
  let library;

  beforeEach(() => {
    library = new Library();
    library.add("Дюна", 2);
  });

  test("выдача", () => {
    library.take("Дюна");
    expect(library.available("Дюна")).toBe(1);
  });
note: |
  В Jest beforeEach перезаписывает общую переменную, и по коду теста не
  видно, откуда она взялась. В pytest зависимость — это параметр функции:
  сразу видно, что тест использует, а pytest по имени параметра находит
  фикстуру и вызывает её заново для каждого теста.
```

Почему фикстура — именно аргумент:

- зависимости теста видны в его заголовке;
- нет общей изменяемой переменной — каждый тест получает свой свежий объект;
- фикстуры могут зависеть друг от друга так же, через параметры;
- тесту не нужно ничего импортировать: pytest сам ищет фикстуру по имени.

**Уборка после теста** (как `afterEach`) — через `yield`: всё до `yield` —
подготовка, после — уборка. Она выполнится, даже если тест упал.

```python static
@pytest.fixture
def db_connection():
    conn = connect("test.db")
    yield conn          # тест работает с conn
    conn.close()        # уборка после теста
```

У pytest есть встроенные фикстуры: `tmp_path` — временная папка
(`pathlib.Path`), `monkeypatch` — подмены (о нём в следующем уроке),
`capsys` — перехват `print`. По умолчанию фикстура создаётся заново для
каждого теста; `@pytest.fixture(scope="module")` — одна на файл (для дорогой
подготовки, которую тесты не меняют).

**conftest.py.** Фикстуры, нужные нескольким файлам, кладут в `conftest.py`.
pytest загружает его сам: фикстуры оттуда видны всем тестам в этой папке
и вложенных, без всяких `import`.

```text
library/
├── library.py
└── tests/
    ├── conftest.py        # фикстура library — общая
    ├── test_books.py      # def test_...(library): — работает без import
    └── test_loans.py
```

:::trap Общий объект на уровне модуля
Если создать `library = Library()` прямо в файле тестов, все тесты будут
менять один и тот же объект. Тогда результат зависит от порядка запуска:
по отдельности тест проходит, вместе с другими — падает. Фикстура решает это.
:::

:::trap Фикстуру не вызывают
Внутри теста не пишите `library()` — вы получите ошибку
`Fixtures are not meant to be called directly`. Фикстура попадает в тест
только через параметр. Опечатка в имени параметра даст
`fixture 'libary' not found` — проверьте написание.
:::

:::note В Django-проекте
Для Django ставят плагин `pytest-django`. Он добавляет фикстуры `client`
(тестовый HTTP-клиент) и `admin_user`, а метка `@pytest.mark.django_db`
даёт тесту чистую тестовую базу. Настройки — в `pyproject.toml`:

```toml
[tool.pytest.ini_options]
DJANGO_SETTINGS_MODULE = "config.settings"
python_files = ["test_*.py", "tests.py"]
```
:::

```exercise
id: quiz-fixture-calls
type: quiz
prompt: |
  Три теста в файле принимают параметр `library`, фикстура объявлена как
  `@pytest.fixture` без параметров. Сколько раз выполнится функция `library()`
  при запуске этого файла?
options:
  - "1 — результат запоминается для всех тестов"
  - "3 — для каждого теста заново"
  - "0 — её нужно вызвать вручную"
  - Зависит от порядка тестов
answer: 1
explain: |
  По умолчанию у фикстуры `scope="function"`: pytest вызывает её перед
  каждым тестом, который её просит. Поэтому тесты не влияют друг на друга.
```

```exercise
id: quiz-conftest
type: quiz
prompt: |
  Фикстура `library` нужна тестам в `tests/test_books.py` и
  `tests/test_loans.py`. Куда её положить, чтобы оба файла видели её
  без `import`?
options:
  - "`tests/conftest.py`"
  - "`tests/fixtures.py`"
  - В каждый файл тестов отдельно — иначе никак
  - "`library.py` рядом с кодом"
answer: 0
explain: |
  `conftest.py` pytest загружает сам, и фикстуры из него доступны всем тестам
  этой папки и вложенных. Из любого другого файла их пришлось бы импортировать.
```

```exercise
id: fixture-library
type: code
title: Фикстура с книгами
packages: [pytest]
prompt: |
  Есть класс `Library`. Напишите:

  1. Фикстуру `library`, которая возвращает новую библиотеку, где
     «Дюна» есть в 2 экземплярах, а «Солярис» — в 1.
  2. Тест: после выдачи «Дюны» свободных экземпляров «Дюны» становится 1.
  3. Тест: после выдачи единственного «Соляриса» повторная выдача
     бросает `ValueError`.

  Оба теста должны получать библиотеку через параметр `library`.
starter: |
  import pytest


  class Library:
      def __init__(self):
          self.copies = {}

      def add(self, title, copies=1):
          self.copies[title] = self.copies.get(title, 0) + copies

      def take(self, title):
          if self.copies.get(title, 0) == 0:
              raise ValueError(f"Нет свободных экземпляров: {title}")
          self.copies[title] -= 1

      def available(self, title):
          return self.copies.get(title, 0)


  @pytest.fixture
  def library():
      ...


  def test_take_decreases(library):
      ...


  def test_last_copy(library):
      ...
solution: |
  import pytest


  class Library:
      def __init__(self):
          self.copies = {}

      def add(self, title, copies=1):
          self.copies[title] = self.copies.get(title, 0) + copies

      def take(self, title):
          if self.copies.get(title, 0) == 0:
              raise ValueError(f"Нет свободных экземпляров: {title}")
          self.copies[title] -= 1

      def available(self, title):
          return self.copies.get(title, 0)


  @pytest.fixture
  def library():
      lib = Library()
      lib.add("Дюна", copies=2)
      lib.add("Солярис")
      return lib


  def test_take_decreases(library):
      library.take("Дюна")
      assert library.available("Дюна") == 1


  def test_last_copy(library):
      library.take("Солярис")
      with pytest.raises(ValueError):
          library.take("Солярис")
check: |
  import inspect
  assert "@pytest.fixture" in SOURCE, "Объявите фикстуру через @pytest.fixture."
  users = [name for name, obj in list(globals().items())
           if name.startswith("test_") and callable(obj)
           and "library" in inspect.signature(obj).parameters]
  assert len(users) >= 2, "Оба теста должны получать библиотеку через параметр library."
  code, out = run_pytest(SOURCE)
  assert code == 0, "На правильном классе тесты должны проходить. Вывод pytest:\n" + out[-1500:]
  mutants = [
      ("take не уменьшает число экземпляров",
       "class Library(Library):\n    def take(self, title):\n        if self.copies.get(title, 0) == 0:\n            raise ValueError('нет')\n"),
      ("take разрешает выдать книгу, которой не осталось",
       "class Library(Library):\n    def take(self, title):\n        self.copies[title] = self.copies.get(title, 0) - 1\n"),
  ]
  for what, broken in mutants:
      code, out = run_pytest(SOURCE + "\n\n" + broken)
      assert code == 1, f"Тесты не заметили поломку: {what}."
hints:
  - "Фикстура создаёт `Library()`, добавляет книги через `add` и возвращает объект через `return`."
  - "Во втором тесте: сначала `library.take(\"Солярис\")`, затем `with pytest.raises(ValueError):` и ещё раз `take`."
  - "Фикстура: `lib = Library()` / `lib.add(\"Дюна\", copies=2)` / `lib.add(\"Солярис\")` / `return lib`."
explain: |
  pytest видит параметр `library`, вызывает одноимённую фикстуру и передаёт
  её результат в тест. Каждый тест получает свою библиотеку, поэтому выдача
  в одном тесте не влияет на другой.
```

## Итог
- Фикстура — функция с `@pytest.fixture`; тест получает её через параметр с тем же именем.
- По умолчанию фикстура создаётся заново для каждого теста.
- `yield` в фикстуре — подготовка до, уборка после.
- Общие фикстуры живут в `conftest.py` и видны без импорта.

# Моки: подменяем внешний мир {#mocks}

## Зачем это
Функция отправляет письмо, ходит в сеть или в платёжную систему. В тесте
этого делать нельзя: подменяем зависимость «куклой» и проверяем, как её
вызвали.

## Как это устроено
`Mock` из стандартного модуля `unittest.mock` — аналог `jest.fn()`. Его можно
вызвать с любыми аргументами, обратиться к любому атрибуту, а потом спросить,
что с ним делали.

```python
from unittest.mock import Mock

sender = Mock()
sender.send("anna@example.com", "Срок сдачи — завтра")

print(sender.send.called)        # True
print(sender.send.call_count)    # 1
sender.send.assert_called_once_with("anna@example.com", "Срок сдачи — завтра")

rate = Mock(return_value=42)     # что вернуть при вызове
print(rate())

flaky = Mock(side_effect=ConnectionError("нет сети"))   # бросить ошибку
try:
    flaky()
except ConnectionError as error:
    print("Поймали:", error)
```

Самый простой способ подсунуть мок — передать зависимость аргументом:

```python
from unittest.mock import Mock


def send_reminder(loan, sender):
    sender.send(loan["email"], f"Пора вернуть «{loan['title']}»")


def test_send_reminder():
    sender = Mock()
    send_reminder({"email": "anna@example.com", "title": "Дюна"}, sender)
    sender.send.assert_called_once_with("anna@example.com", "Пора вернуть «Дюна»")


test_send_reminder()
print("тест прошёл")
```

```vs
python: |
  from unittest.mock import Mock

  sender = Mock()
  sender.send("anna@example.com", "Привет")
  sender.send.assert_called_once_with("anna@example.com", "Привет")
  print(sender.send.call_count)
js: |
  const sender = { send: vi.fn() };
  sender.send("anna@example.com", "Привет");
  expect(sender.send).toHaveBeenCalledWith("anna@example.com", "Привет");
  console.log(sender.send.mock.calls.length);
note: |
  В JS мок-функцию вкладывают в объект руками. Mock в Python сам создаёт
  вложенные моки при первом обращении: sender.send появился автоматически.
  Проверки — методы самого мока (assert_called_once_with), а не матчеры expect.
```

Если зависимость нельзя передать аргументом (функция сама импортирует
модуль), её подменяют на время теста. Это аналог `jest.mock()` /
`vi.spyOn()`:

```python static
# notify.py
from mailer import send_email

def remind(email):
    send_email(email, "Пора вернуть книгу")


# test_notify.py
from unittest.mock import patch
import notify


def test_remind_with_patch():
    with patch("notify.send_email") as fake:
        notify.remind("anna@example.com")
    fake.assert_called_once()


def test_remind_with_monkeypatch(monkeypatch):
    calls = []
    monkeypatch.setattr(notify, "send_email", lambda *args: calls.append(args))
    notify.remind("anna@example.com")
    assert calls == [("anna@example.com", "Пора вернуть книгу")]


def test_env(monkeypatch):
    monkeypatch.setenv("MAX_BOOKS", "5")    # переменная окружения только на этот тест
```

`patch` из `unittest.mock` и фикстура `monkeypatch` из pytest делают одно и
то же: подменяют атрибут и сами возвращают всё как было после теста.

:::trap Подменяйте там, где используют
`from mailer import send_email` копирует ссылку на функцию в модуль `notify`.
Подмена `mailer.send_email` уже ничего не изменит — `notify` держит старую
ссылку. Поэтому патчат `notify.send_email`: имя в том модуле, где его вызывают.
:::

:::trap Мок соглашается на всё
`sender.sned("…")` с опечаткой не упадёт: Mock создаст метод `sned` и
запишет вызов. Создавайте мок по образцу класса — `Mock(spec=EmailSender)` —
тогда несуществующие методы будут давать `AttributeError`. Опечатки в самих
проверках (`assert_called_ones_with`) Python ловит сам.
:::

```exercise
id: predict-mock
type: predict
prompt: Что напечатает этот код?
code: |
  from unittest.mock import Mock

  sender = Mock()
  sender.send("anna@example.com", "Срок сдачи завтра")
  sender.send("boris@example.com", "Срок сдачи сегодня")

  print(sender.send.call_count)
  print(sender.send.call_args)
  print(sender.called)
  print(sender.send.called)
answer: |
  2
  call('boris@example.com', 'Срок сдачи сегодня')
  False
  True
explain: |
  Мок помнит каждый вызов: `call_count` — сколько их было, `call_args` —
  аргументы последнего. Вызывали `sender.send`, а не сам `sender`, поэтому
  `sender.called` — `False`: у каждого вложенного мока своя история.
```

```exercise
id: quiz-patch-target
type: quiz
prompt: |
  В `notify.py` написано `from mailer import send_email`, и функция
  `notify.remind()` вызывает `send_email(...)`. Что передать в `patch(...)`,
  чтобы в тесте письма не отправлялись?
options:
  - "`patch(\"mailer.send_email\")`"
  - "`patch(\"notify.send_email\")`"
  - "`patch(\"send_email\")`"
answer: 1
explain: |
  После `from mailer import send_email` у модуля `notify` своя ссылка на
  функцию, и `remind` берёт её оттуда. Подменять нужно именно `notify.send_email`.
```

```exercise
id: mock-reminders
type: code
title: Тесты для напоминаний
packages: [pytest]
prompt: |
  Функция `send_reminders(loans, sender)` отправляет письмо по каждой выдаче,
  где до срока остался 1 день или меньше, и возвращает число писем.

  Напишите тесты с `Mock` вместо настоящего отправителя:

  - выдача с `days_left` = 1 → `sender.send` вызван ровно один раз с адресом
    и текстом `Пора вернуть «Дюна»`;
  - выдача с `days_left` = 5 → `sender.send` не вызывался
    (`assert_not_called()`), функция вернула 0.
starter: |
  from unittest.mock import Mock


  def send_reminders(loans, sender):
      """Напоминает о книгах, которые пора вернуть. Возвращает число писем."""
      sent = 0
      for loan in loans:
          if loan["days_left"] <= 1:
              sender.send(loan["email"], f"Пора вернуть «{loan['title']}»")
              sent += 1
      return sent


  def test_reminder_sent():
      ...


  def test_no_reminder_too_early():
      ...
solution: |
  from unittest.mock import Mock


  def send_reminders(loans, sender):
      """Напоминает о книгах, которые пора вернуть. Возвращает число писем."""
      sent = 0
      for loan in loans:
          if loan["days_left"] <= 1:
              sender.send(loan["email"], f"Пора вернуть «{loan['title']}»")
              sent += 1
      return sent


  def test_reminder_sent():
      sender = Mock()
      loans = [{"email": "anna@example.com", "title": "Дюна", "days_left": 1}]
      assert send_reminders(loans, sender) == 1
      sender.send.assert_called_once_with("anna@example.com", "Пора вернуть «Дюна»")


  def test_no_reminder_too_early():
      sender = Mock()
      loans = [{"email": "anna@example.com", "title": "Дюна", "days_left": 5}]
      assert send_reminders(loans, sender) == 0
      sender.send.assert_not_called()
check: |
  assert "Mock(" in SOURCE, "Создайте отправителя-мок: sender = Mock()."
  code, out = run_pytest(SOURCE)
  assert code != 5, "pytest не нашёл ни одного теста: имена функций должны начинаться с test_."
  assert code == 0, "На правильной функции тесты должны проходить. Вывод pytest:\n" + out[-1500:]
  mutants = [
      ("письма уходят всем, даже если до срока ещё 5 дней",
       "def send_reminders(loans, sender):\n    for loan in loans:\n        sender.send(loan['email'], f\"Пора вернуть «{loan['title']}»\")\n    return len(loans)\n"),
      ("за день до срока письмо не отправляется",
       "def send_reminders(loans, sender):\n    sent = 0\n    for loan in loans:\n        if loan['days_left'] < 1:\n            sender.send(loan['email'], f\"Пора вернуть «{loan['title']}»\")\n            sent += 1\n    return sent\n"),
      ("в письме не тот текст",
       "def send_reminders(loans, sender):\n    sent = 0\n    for loan in loans:\n        if loan['days_left'] <= 1:\n            sender.send(loan['email'], 'Пора вернуть книгу')\n            sent += 1\n    return sent\n"),
      ("письмо уходит дважды",
       "def send_reminders(loans, sender):\n    sent = 0\n    for loan in loans:\n        if loan['days_left'] <= 1:\n            sender.send(loan['email'], f\"Пора вернуть «{loan['title']}»\")\n            sender.send(loan['email'], f\"Пора вернуть «{loan['title']}»\")\n            sent += 1\n    return sent\n"),
  ]
  for what, broken in mutants:
      code, out = run_pytest(SOURCE + "\n\n" + broken)
      assert code == 1, f"Тесты не заметили поломку: {what}."
hints:
  - "Создайте `sender = Mock()` и передайте его в `send_reminders` вместе со списком из одной выдачи."
  - "Для первого теста подойдёт `sender.send.assert_called_once_with(адрес, текст)`, для второго — `sender.send.assert_not_called()`."
  - "`loans = [{\"email\": \"anna@example.com\", \"title\": \"Дюна\", \"days_left\": 1}]` / `assert send_reminders(loans, sender) == 1` / `sender.send.assert_called_once_with(\"anna@example.com\", \"Пора вернуть «Дюна»\")`."
explain: |
  Мок записывает каждый вызов, поэтому можно проверить и сам факт отправки,
  и число писем, и точные аргументы. `assert_called_once_with` ловит и лишнее
  письмо, и не тот текст; `assert_not_called` — письмо, которого быть не должно.
```

## Итог
- `Mock()` — аналог `jest.fn()`: записывает вызовы, `return_value` и `side_effect` задают поведение.
- Проверки: `assert_called_once_with`, `assert_not_called`, `call_count`, `call_args`.
- Проще всего передать зависимость аргументом; иначе — `patch` или `monkeypatch`.
- Патчите имя в том модуле, где его вызывают.

# Время в тестах {#time}

## Зачем это
«Просрочена ли книга» зависит от текущего момента. Тест, который внутри
зовёт `datetime.now()`, сегодня проходит, а через неделю падает сам собой.

## Как это устроено
Самый надёжный приём — не брать «сейчас» внутри функции, а принимать его
аргументом. В коде проекта передаёте настоящее время, в тестах — любое
нужное.

```python
from datetime import datetime, timezone


def is_overdue(due_at, now=None):
    if now is None:
        now = datetime.now(timezone.utc)
    return now > due_at


due = datetime(2026, 3, 1, 12, 0, tzinfo=timezone.utc)
print(is_overdue(due, now=datetime(2026, 3, 1, 11, 59, tzinfo=timezone.utc)))  # False
print(is_overdue(due, now=datetime(2026, 3, 1, 12, 1, tzinfo=timezone.utc)))   # True
```

Тест с фиксированным `now` даёт один и тот же результат сегодня, завтра и
на сервере CI в другом часовом поясе. Даты в тестах — с `tzinfo`, как
в главе о датах: сравнивать «наивное» и «осведомлённое» время Python не даст.

```vs
python: |
  from datetime import datetime, timezone


  def is_overdue(due_at, now=None):
      if now is None:
          now = datetime.now(timezone.utc)
      return now > due_at


  due = datetime(2026, 3, 1, tzinfo=timezone.utc)
  print(is_overdue(due, now=datetime(2026, 3, 2, tzinfo=timezone.utc)))
js: |
  function isOverdue(dueAt, now = new Date()) {
    return now > dueAt;
  }

  // или подмена часов во всём тесте:
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-03-02T00:00:00Z"));
note: |
  В JS значение по умолчанию new Date() вычисляется при каждом вызове.
  В Python — один раз, когда создаётся функция. Поэтому в Python по
  умолчанию ставят None и берут время уже внутри функции.
```

:::trap now=datetime.now() в заголовке функции
`def is_overdue(due_at, now=datetime.now(timezone.utc))` запомнит момент
запуска программы. Через сутки работы сервера функция всё ещё будет думать,
что «сейчас» — вчера. Это та же ловушка, что со списком в значении по
умолчанию: значения по умолчанию вычисляются один раз.
:::

Когда передать время аргументом нельзя, его подменяют: `monkeypatch`
на функции, которая возвращает «сейчас», или библиотеки `freezegun` и
`time-machine` — аналоги `vi.useFakeTimers()`. В Django «сейчас» берут
из `django.utils.timezone.now()`, и в тестах подменяют именно его.

```exercise
id: predict-default-now
type: predict
prompt: |
  Функция `tick` имитирует часы: каждый вызов — следующий «момент».
  Что напечатает код?
code: |
  moment = 0


  def tick():
      global moment
      moment += 1
      return moment


  def log(at=tick()):
      return at


  print(log(), log(), log(tick()))
answer: |
  1 1 2
explain: |
  `tick()` в заголовке выполнилась один раз — когда Python создавал функцию
  `log`, и значение по умолчанию навсегда стало 1. Только явный вызов
  `log(tick())` получил новый момент. С `datetime.now()` в заголовке
  происходит то же самое.
```

```exercise
id: fix-now-argument
type: fix
title: Время — аргументом
prompt: |
  Функцию `is_overdue` невозможно надёжно протестировать: она сама берёт
  текущее время. Переделайте её:

  - добавьте параметр `now` со значением по умолчанию `None`;
  - если `now` не передали, берите `datetime.now(timezone.utc)` внутри функции;
  - книга просрочена, если `now` строго позже `due_at`.
starter: |
  from datetime import datetime, timedelta, timezone


  def is_overdue(due_at):
      return datetime.now(timezone.utc) > due_at
solution: |
  from datetime import datetime, timedelta, timezone


  def is_overdue(due_at, now=None):
      if now is None:
          now = datetime.now(timezone.utc)
      return now > due_at
check: |
  import inspect
  params = inspect.signature(is_overdue).parameters
  assert "now" in params, "Добавьте функции параметр now."
  assert params["now"].default is None, "Значение now по умолчанию должно быть None, а время — браться внутри функции."
  due = datetime(2026, 3, 1, 12, 0, tzinfo=timezone.utc)
  cases = [
      (datetime(2026, 3, 1, 11, 0, tzinfo=timezone.utc), False),
      (datetime(2026, 3, 1, 12, 0, tzinfo=timezone.utc), False),
      (datetime(2026, 3, 1, 12, 0, 1, tzinfo=timezone.utc), True),
      (datetime(2026, 4, 1, tzinfo=timezone.utc), True),
  ]
  for now, expected in cases:
      result = is_overdue(due, now=now)
      assert result == expected, f"is_overdue(срок {due}, now={now}): ожидали {expected}, получили {result!r}"
  long_ago = datetime(2000, 1, 1, tzinfo=timezone.utc)
  far_future = datetime(2100, 1, 1, tzinfo=timezone.utc)
  assert is_overdue(long_ago) is True, "Без now функция должна сравнивать с текущим временем: срок в 2000 году уже прошёл."
  assert is_overdue(far_future) is False, "Без now функция должна сравнивать с текущим временем: срок в 2100 году ещё не наступил."
hints:
  - "Заголовок функции: `def is_overdue(due_at, now=None):`."
  - "Внутри: если `now is None`, присвойте `now = datetime.now(timezone.utc)`."
  - "`if now is None:` / `now = datetime.now(timezone.utc)` / `return now > due_at`."
explain: |
  Теперь «сейчас» приходит снаружи: тесты передают фиксированный момент,
  а рабочий код может ничего не передавать. `None` по умолчанию нужен,
  чтобы текущее время бралось при каждом вызове, а не один раз при запуске.
```

## Итог
- Не берите «сейчас» внутри логики — принимайте `now` аргументом.
- По умолчанию `now=None`, а `datetime.now(...)` — внутри функции.
- В тестах — фиксированные даты с `tzinfo`.
- Если подменить иначе нельзя — `monkeypatch`, `freezegun`, `time-machine`.

# Каким должен быть хороший тест {#good-test}

## Зачем это
Тесты — тоже код, который читают и поддерживают. Плохой тест либо ничего
не ловит, либо падает от любой безобидной правки.

## Как это устроено
Хороший тест:

- **Проверяет одно поведение**, и его имя это поведение описывает:
  `test_last_copy_cannot_be_taken_twice`, а не `test_take2`.
- **Устроен по схеме «подготовка — действие — проверка»** (Arrange — Act —
  Assert): сначала данные, потом один вызов, потом assert.
- **Независим**: не опирается на другие тесты и порядок запуска.
- **Детерминирован**: без настоящего времени, сети и случайности без `seed`.
- **Проверяет поведение, а не устройство**: результат и видимые эффекты,
  а не внутренние переменные. Тогда рефакторинг не ломает тесты.
- **Ходит по границам**: 0, пустой список, ровно на пределе, на единицу больше.
- **Падает, если код сломан.** Мысленно испортите функцию — заметит ли тест?
  Тренажёр в этой главе делает именно это: запускает ваши тесты на
  «мутантах».

```python static
def test_last_copy_cannot_be_taken_twice():
    # подготовка
    library = Library()
    library.add("Солярис", copies=1)
    library.take("Солярис")

    # действие и проверка
    with pytest.raises(ValueError):
        library.take("Солярис")
```

Связанные тесты можно сгруппировать в класс — аналог `describe`.
Класс называется `Test…`, без `__init__`, наследовать ничего не нужно:

```vs
python: |
  # static
  class TestTake:
      def test_decreases_copies(self, library):
          library.take("Дюна")
          assert library.available("Дюна") == 1

      def test_unknown_book(self, library):
          with pytest.raises(ValueError):
              library.take("Нет такой")
js: |
  describe("take", () => {
    it("уменьшает число экземпляров", () => {
      library.take("Дюна");
      expect(library.available("Дюна")).toBe(1);
    });

    it("не выдаёт неизвестную книгу", () => {
      expect(() => library.take("Нет такой")).toThrow();
    });
  });
note: |
  Вложенных describe и строковых имён в pytest нет: группа — это класс
  Test…, тест — метод test_… с обязательным self. Фикстуры приходят так же,
  через параметры метода.
```

:::tip Покрытие — не цель
`pytest --cov` (плагин `pytest-cov`) показывает, какие строки выполнялись
в тестах. Это полезно, чтобы найти непроверенные ветки, но 100 % покрытия
не значит, что тесты что-то ловят: строка может выполниться без единого assert.
:::

```exercise
id: quiz-good-test
type: quiz
prompt: Какие из этих тестов никогда не упадут, даже если `fine` сломается?
options:
  - "`def test_fine(): print(fine(3))`"
  - "`def test_fine(): assert fine(3) == 30`"
  - "`def test_fine(): assert (fine(3) == 30, \"три дня\")`"
  - "`def test_fine(): assert fine(3) == fine(3)`"
answer: [0, 2, 3]
explain: |
  Без assert тест падает только от исключения. Assert в скобках проверяет
  непустой кортеж — он всегда истинен. А `fine(3) == fine(3)` сравнивает
  функцию саму с собой. Только второй тест сверяет результат с ожидаемым числом.
```

```exercise
id: mutants-overdue
type: code
title: Поймайте мутантов
packages: [pytest]
prompt: |
  Напишите тесты для `is_overdue(due_at, now)`: книга просрочена, если `now`
  **строго позже** срока `due_at`.

  Тренажёр запустит ваши тесты на трёх сломанных версиях функции, и каждую
  они должны поймать. Одна из версий ошибается ровно в момент срока.
starter: |
  import pytest
  from datetime import datetime, timedelta, timezone


  def is_overdue(due_at, now):
      return now > due_at


  DUE = datetime(2026, 3, 1, 12, 0, tzinfo=timezone.utc)


  def test_is_overdue():
      ...
solution: |
  import pytest
  from datetime import datetime, timedelta, timezone


  def is_overdue(due_at, now):
      return now > due_at


  DUE = datetime(2026, 3, 1, 12, 0, tzinfo=timezone.utc)


  @pytest.mark.parametrize("now, expected", [
      (DUE - timedelta(days=1), False),
      (DUE, False),
      (DUE + timedelta(seconds=1), True),
      (DUE + timedelta(days=10), True),
  ])
  def test_is_overdue(now, expected):
      assert is_overdue(DUE, now) is expected
check: |
  code, out = run_pytest(SOURCE)
  assert code != 5, "pytest не нашёл ни одного теста: имена функций должны начинаться с test_."
  assert code == 0, "На правильной функции тесты должны проходить. Вывод pytest:\n" + out[-1500:]
  mutants = [
      ("книга считается просроченной уже в момент срока",
       "def is_overdue(due_at, now):\n    return now >= due_at\n"),
      ("функция всегда отвечает «не просрочена»",
       "def is_overdue(due_at, now):\n    return False\n"),
      ("сравнение перевёрнуто",
       "def is_overdue(due_at, now):\n    return due_at > now\n"),
  ]
  for what, broken in mutants:
      code, out = run_pytest(SOURCE + "\n\n" + broken)
      assert code == 1, f"Тесты не заметили поломку: {what}."
hints:
  - "Нужны три ситуации: до срока, ровно в срок, после срока."
  - "Ровно в срок (`now == due_at`) книга ещё не просрочена — этот случай ловит мутанта с `>=`."
  - "`@pytest.mark.parametrize(\"now, expected\", [(DUE - timedelta(days=1), False), (DUE, False), (DUE + timedelta(seconds=1), True)])` и в теле — `assert is_overdue(DUE, now) is expected`."
explain: |
  Мутант «всегда False» ловит любой случай после срока, перевёрнутое
  сравнение — случай до срока, а `>=` вместо `>` — только момент ровно
  в срок. Граничное значение — самый ценный тест.
```

## Итог
- Один тест — одно поведение, понятное имя, схема «подготовка — действие — проверка».
- Тесты независимы и детерминированы: без общего состояния, сети и «сейчас».
- Проверяйте поведение и границы, а не внутреннее устройство.
- Главный вопрос к тесту: упадёт ли он, если код сломать?

# Босс главы: тесты для стойки выдачи {#boss}

Соберите всё вместе: параметризацию, `pytest.raises`, фикстуру, мок и
фиксированное время.

```exercise
id: boss-loan-desk
type: code
title: Тесты для стойки выдачи
boss: true
packages: [pytest]
prompt: |
  Ниже — код стойки выдачи книг. Правила:

  1. `fine(due_at, returned_at)`: 10 ₽ за каждый **полный** день просрочки,
     но не больше 300 ₽. Вернули вовремя или раньше — 0. Опоздание на
     23 часа — ещё не полный день, штраф 0.
  2. `fine` бросает `ValueError`, если у даты нет часового пояса.
  3. `LoanDesk.take(title, now)` выдаёт книгу на 14 дней и возвращает срок
     возврата. Повторная выдача уже выданной книги — `ValueError`.
  4. `LoanDesk.give_back(title, now)` возвращает сумму штрафа. Если штраф
     больше нуля — один раз вызывает `notifier.send(...)`; если штрафа нет —
     не вызывает.

  Напишите тесты, которые проверяют все четыре правила. Обязательно
  используйте `@pytest.mark.parametrize`, `pytest.raises`, фикстуру
  (`@pytest.fixture`) и `Mock`. Тренажёр запустит тесты на шести сломанных
  версиях кода — каждую нужно поймать.
starter: |
  import pytest
  from datetime import datetime, timedelta, timezone
  from unittest.mock import Mock

  LOAN_DAYS = 14
  DAY_FINE = 10
  MAX_FINE = 300


  def fine(due_at, returned_at):
      """10 ₽ за каждый полный день просрочки, но не больше 300 ₽."""
      if due_at.tzinfo is None or returned_at.tzinfo is None:
          raise ValueError("Даты должны быть с часовым поясом")
      days_late = (returned_at - due_at).days
      if days_late <= 0:
          return 0
      return min(days_late * DAY_FINE, MAX_FINE)


  class LoanDesk:
      """Стойка выдачи: выдаёт книги и принимает их обратно."""

      def __init__(self, notifier):
          self.notifier = notifier
          self.loans = {}  # название -> срок возврата

      def take(self, title, now):
          if title in self.loans:
              raise ValueError(f"Книга уже выдана: {title}")
          self.loans[title] = now + timedelta(days=LOAN_DAYS)
          return self.loans[title]

      def give_back(self, title, now):
          due_at = self.loans.pop(title)
          amount = fine(due_at, now)
          if amount:
              self.notifier.send(f"Штраф за «{title}»: {amount} ₽")
          return amount


  NOW = datetime(2026, 3, 1, 12, 0, tzinfo=timezone.utc)

  # Ваши тесты ниже
solution: |
  import pytest
  from datetime import datetime, timedelta, timezone
  from unittest.mock import Mock

  LOAN_DAYS = 14
  DAY_FINE = 10
  MAX_FINE = 300


  def fine(due_at, returned_at):
      """10 ₽ за каждый полный день просрочки, но не больше 300 ₽."""
      if due_at.tzinfo is None or returned_at.tzinfo is None:
          raise ValueError("Даты должны быть с часовым поясом")
      days_late = (returned_at - due_at).days
      if days_late <= 0:
          return 0
      return min(days_late * DAY_FINE, MAX_FINE)


  class LoanDesk:
      """Стойка выдачи: выдаёт книги и принимает их обратно."""

      def __init__(self, notifier):
          self.notifier = notifier
          self.loans = {}  # название -> срок возврата

      def take(self, title, now):
          if title in self.loans:
              raise ValueError(f"Книга уже выдана: {title}")
          self.loans[title] = now + timedelta(days=LOAN_DAYS)
          return self.loans[title]

      def give_back(self, title, now):
          due_at = self.loans.pop(title)
          amount = fine(due_at, now)
          if amount:
              self.notifier.send(f"Штраф за «{title}»: {amount} ₽")
          return amount


  NOW = datetime(2026, 3, 1, 12, 0, tzinfo=timezone.utc)


  @pytest.mark.parametrize("late, expected", [
      (timedelta(days=-1), 0),
      (timedelta(0), 0),
      (timedelta(hours=23), 0),
      (timedelta(days=1), 10),
      (timedelta(days=3, hours=5), 30),
      (timedelta(days=100), 300),
  ])
  def test_fine(late, expected):
      assert fine(NOW, NOW + late) == expected


  def test_fine_needs_timezone():
      with pytest.raises(ValueError):
          fine(NOW, datetime(2026, 3, 5, 12, 0))


  @pytest.fixture
  def notifier():
      return Mock()


  @pytest.fixture
  def desk(notifier):
      return LoanDesk(notifier)


  def test_take_gives_14_days(desk):
      assert desk.take("Дюна", NOW) == NOW + timedelta(days=14)


  def test_cannot_take_twice(desk):
      desk.take("Дюна", NOW)
      with pytest.raises(ValueError):
          desk.take("Дюна", NOW)


  def test_late_return_sends_fine(desk, notifier):
      desk.take("Дюна", NOW)
      amount = desk.give_back("Дюна", NOW + timedelta(days=16))
      assert amount == 20
      notifier.send.assert_called_once_with("Штраф за «Дюна»: 20 ₽")


  def test_return_on_time_is_silent(desk, notifier):
      desk.take("Дюна", NOW)
      assert desk.give_back("Дюна", NOW + timedelta(days=10)) == 0
      notifier.send.assert_not_called()
check: |
  for piece, hint in [
      ("parametrize", "Используйте @pytest.mark.parametrize для штрафов."),
      ("pytest.raises", "Ошибки проверяйте через pytest.raises."),
      ("@pytest.fixture", "Объявите хотя бы одну фикстуру через @pytest.fixture."),
      ("Mock(", "Вместо настоящего notifier передайте Mock()."),
  ]:
      assert piece in SOURCE, hint
  code, out = run_pytest(SOURCE)
  assert code != 5, "pytest не нашёл ни одного теста: имена функций должны начинаться с test_."
  assert code == 0, "На правильном коде тесты должны проходить. Вывод pytest:\n" + out[-1500:]
  mutants = [
      ("у штрафа нет потолка 300 ₽",
       "def fine(due_at, returned_at):\n    if due_at.tzinfo is None or returned_at.tzinfo is None:\n        raise ValueError('пояс')\n    days_late = (returned_at - due_at).days\n    return max(days_late, 0) * DAY_FINE\n"),
      ("неполный день считается целым (23 часа опоздания — уже штраф)",
       "import math\ndef fine(due_at, returned_at):\n    if due_at.tzinfo is None or returned_at.tzinfo is None:\n        raise ValueError('пояс')\n    days_late = math.ceil((returned_at - due_at).total_seconds() / 86400)\n    if days_late <= 0:\n        return 0\n    return min(days_late * DAY_FINE, MAX_FINE)\n"),
      ("fine не проверяет часовой пояс",
       "def fine(due_at, returned_at):\n    due_at = due_at.replace(tzinfo=timezone.utc)\n    returned_at = returned_at.replace(tzinfo=timezone.utc)\n    days_late = (returned_at - due_at).days\n    if days_late <= 0:\n        return 0\n    return min(days_late * DAY_FINE, MAX_FINE)\n"),
      ("книгу выдают на 7 дней вместо 14",
       "LOAN_DAYS = 7\n"),
      ("уже выданную книгу можно выдать ещё раз",
       "class LoanDesk(LoanDesk):\n    def take(self, title, now):\n        self.loans[title] = now + timedelta(days=LOAN_DAYS)\n        return self.loans[title]\n"),
      ("уведомление уходит, даже когда штрафа нет",
       "class LoanDesk(LoanDesk):\n    def give_back(self, title, now):\n        due_at = self.loans.pop(title)\n        amount = fine(due_at, now)\n        self.notifier.send(f'Штраф за «{title}»: {amount} ₽')\n        return amount\n"),
  ]
  for what, broken in mutants:
      code, out = run_pytest(SOURCE + "\n\n" + broken)
      assert code == 1, f"Тесты не заметили поломку: {what}."
hints:
  - "Идите по правилам по очереди. Для `fine` — параметризованный тест «опоздание → штраф»: раньше срока, ровно в срок, 23 часа, 1 день, 100 дней. Для дат без пояса — `pytest.raises(ValueError)` и `datetime(...)` без `tzinfo`."
  - "Для `LoanDesk` сделайте две фикстуры: `notifier` возвращает `Mock()`, `desk(notifier)` возвращает `LoanDesk(notifier)`. Тест может попросить обе — pytest передаст один и тот же мок."
  - "Пример: `desk.take(\"Дюна\", NOW)`, затем `assert desk.give_back(\"Дюна\", NOW + timedelta(days=16)) == 20` и `notifier.send.assert_called_once_with(\"Штраф за «Дюна»: 20 ₽\")`. Парный тест: вернули через 10 дней — 0 и `notifier.send.assert_not_called()`."
explain: |
  Каждое правило закрыто своим тестом, и каждый мутант нарушает одно из них.
  Параметризация с границами (23 часа, ровно в срок, 100 дней) ловит ошибки
  в подсчёте, `pytest.raises` — пропущенную проверку пояса, а мок с
  `assert_called_once_with` и `assert_not_called` — лишние и неверные
  уведомления. Фикстура с параметром `notifier` даёт тесту доступ к тому же
  моку, что получила стойка. Срок «ровно 14 дней» ловит мутанта на 7 дней.
```
