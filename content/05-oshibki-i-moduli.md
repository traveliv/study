---
id: errors-modules
number: 5
title: Ошибки и модули
summary: Читать трассировку, ловить и выбрасывать исключения, раскладывать код по модулям и ставить пакеты через pip и venv.
part: course
---

В JavaScript многое тихо превращается в `undefined` или `NaN`, и ошибка всплывает позже,
в другом месте. Python в таких случаях останавливается сразу и объясняет, что пошло не так.
В этой главе разберёмся, как читать эти объяснения, как обрабатывать ошибки и как
раскладывать код по файлам — модулям и пакетам, из которых состоит любой Django-проект.

# Как читать ошибку {#traceback}

## Зачем это
Когда код падает, Python печатает трассировку (traceback) — путь от точки входа до места
ошибки. Кто умеет читать её за десять секунд, тот не гадает, а сразу идёт в нужную строку.

## Как это устроено
Запустите пример: у второго товара скидка записана строкой `"15"`, а не числом.

```python error
def apply_discount(price, percent):
    return price - price * (percent / 100)

def cart_total(cart):
    total = 0
    for item in cart:
        total += apply_discount(item["price"], item["discount"])
    return total

cart = [
    {"title": "Чайник", "price": 2500, "discount": 10},
    {"title": "Кружка", "price": 400, "discount": "15"},
]
print(cart_total(cart))
```

Трассировку читают снизу вверх: самое важное — в последней строке.

```walk
- code: |
    TypeError: unsupported operand type(s) for /: 'str' and 'int'
  note: Последняя строка — тип исключения и сообщение. Делить строку на число нельзя. С неё и начинаем.
- code: |
    File "<ваш код>", line 2, in apply_discount
      return price - price * (percent / 100)
  note: Строкой выше — где именно это случилось. Строка 2, функция apply_discount, делим percent на 100. Значит, percent оказался строкой.
- code: |
    File "<ваш код>", line 7, in cart_total
      total += apply_discount(item["price"], item["discount"])
  note: Ещё выше — кто вызвал apply_discount. Сюда percent пришёл из item["discount"].
- code: |
    File "<ваш код>", line 14, in <module>
      print(cart_total(cart))
  note: Самый верх — точка входа. `<module>` означает код на верхнем уровне файла, вне функций. Ошибка не в формуле, а в данных — у «Кружки» скидка строкой.
```

```vs
python: |
  # static
  # Python: свежий вызов — последним, сообщение — в самом низу
  Traceback (most recent call last):
    File "shop.py", line 14, in <module>
      print(cart_total(cart))
    File "shop.py", line 7, in cart_total
      total += apply_discount(item["price"], item["discount"])
    File "shop.py", line 2, in apply_discount
      return price - price * (percent / 100)
  TypeError: unsupported operand type(s) for /: 'str' and 'int'
js: |
  // Node: сообщение — в самом верху, свежий вызов — первым
  TypeError: Cannot read properties of undefined (reading 'price')
      at applyDiscount (shop.js:2:16)
      at cartTotal (shop.js:7:14)
      at Object.<anonymous> (shop.js:14:13)
note: |
  Информация та же, порядок обратный. Заголовок `most recent call last` прямо говорит:
  последний вызов — внизу. Поэтому в Python взгляд сразу идёт в конец трассировки.
  Кстати, в JS этот же код с `"15" / 100` не упал бы вовсе: строка тихо превратилась бы в число.
```

Последняя строка начинается с типа исключения. Вот те, что встречаются чаще всего:

| Исключение | Когда возникает | Что было бы в JS |
|---|---|---|
| `NameError` | имя не определено: опечатка, забытый импорт | `ReferenceError` |
| `TypeError` | операция не для этого типа: `"Итого: " + 450`, `len(5)`, лишний аргумент | часто тихое приведение: `"Итого: " + 450` |
| `ValueError` | тип подходит, значение нет: `int("abc")` | `parseInt("abc")` даёт `NaN` |
| `KeyError` | в словаре нет ключа: `prices["кофе"]` | `undefined` |
| `IndexError` | в списке нет индекса: `[10, 20][5]` | `undefined` |
| `AttributeError` | у объекта нет атрибута или метода: `None.title` | `undefined` или `Cannot read properties of null` |
| `ZeroDivisionError` | деление на ноль: `1 / 0` | `Infinity` |

:::trap Ловушка для JS-разработчика
В Python нет `undefined`. Несуществующий ключ, индекс или атрибут — это сразу исключение
в той строке, где проблема, а не «тихое» значение, которое сломает что-то тремя функциями ниже.
Это удобно: место падения почти всегда совпадает с местом ошибки.
:::

````exercise
id: traceback-where
type: quiz
title: Где ошибка?
prompt: |
  Код упал с такой трассировкой. Где Python обнаружил ошибку?

  ```text
  Traceback (most recent call last):
    File "library.py", line 20, in <module>
      report(books)
    File "library.py", line 12, in report
      print(format_book(book))
    File "library.py", line 5, in format_book
      return book["title"] + " — " + book["autor"]
  KeyError: 'autor'
  ```
options:
  - "В строке 20: вызов report(books) на верхнем уровне файла"
  - "В строке 12, функция report: печать результата"
  - "В строке 5, функция format_book: в словаре book нет ключа 'autor'"
  - "Нельзя понять без отладчика"
answer: 2
explain: |
  Читаем снизу вверх: `KeyError: 'autor'` — нет такого ключа, а строкой выше — место:
  строка 5 в `format_book`. Скорее всего, это опечатка: ключ называется `author`.
  Строки выше лишь показывают, как программа туда дошла.
````

```exercise
id: predict-error-types
type: predict
title: Какое исключение?
prompt: |
  Функция `what_error` выполняет переданное действие и возвращает имя исключения
  (как она это делает, разберём в следующем уроке). Что напечатает код?
code: |
  def what_error(action):
      try:
          action()
      except Exception as error:
          return type(error).__name__
      return "без ошибки"

  print(what_error(lambda: int("12.5")))
  print(what_error(lambda: int(" 42 ")))
  print(what_error(lambda: [10, 20, 30][3]))
  print(what_error(lambda: [10, 20, 30][-1]))
  print(what_error(lambda: "Итого: " + 450))
  print(what_error(lambda: {"чай": 120}.get("кофе")))
  print(what_error(lambda: "чай".uper()))
answer: |
  ValueError
  без ошибки
  IndexError
  без ошибки
  TypeError
  без ошибки
  AttributeError
explain: |
  `int("12.5")` — `ValueError` (в JS `parseInt` вернул бы 12), а пробелы по краям `int` прощает.
  Индекс 3 в списке из трёх элементов — `IndexError`, а `-1` — это последний элемент.
  Строку с числом Python не складывает — `TypeError`. `.get()` для отсутствующего ключа
  спокойно возвращает `None`. Опечатка в имени метода — `AttributeError`.
```

## Итог
- Трассировку читают снизу вверх: тип и сообщение, затем место, затем цепочка вызовов.
- `<module>` — код верхнего уровня файла, остальные строки — функции.
- Python не возвращает `undefined` и `NaN`: он бросает исключение там, где проблема.

# try и except {#try-except}

## Зачем это
Часть ошибок — не баги, а нормальная жизнь: пользователь ввёл «три» вместо 3, файла нет,
сервер не ответил. Такие ошибки перехватывают и обрабатывают, а не падают.

## Как это устроено
Опасный код кладут в `try`, а в `except` пишут, какое исключение ловим и что делать.

```python
def parse_quantity(text):
    try:
        return int(text)
    except ValueError:
        print(f"Не число: {text!r}, считаем 0")
        return 0

print(parse_quantity("3"))
print(parse_quantity("три"))
```

Полная форма — с `else` и `finally`:

```vs
python: |
  def read_price(text):
      try:
          price = float(text)
      except ValueError as error:
          print("Ошибка:", error)
          return None
      else:
          print("Цена прочитана")
          return price
      finally:
          print("Проверка закончена")

  print(read_price("99.90"))
  print(read_price("бесплатно"))
js: |
  function readPrice(text) {
    try {
      const price = Number(text);
      if (Number.isNaN(price)) throw new Error(`could not convert: ${text}`);
      console.log("Цена прочитана");
      return price;
    } catch (error) {
      console.log("Ошибка:", error.message);
      return null;
    } finally {
      console.log("Проверка закончена");
    }
  }
note: |
  `catch` превратился в `except`, и в нём сразу указан тип: этот блок ловит только
  `ValueError`. `as error` даёт имя пойманному объекту (в JS — `catch (error)`).
  Блок `else` выполняется, только если в `try` ошибки не было — в JS такого нет.
  В него кладут код, чьи ошибки мы ловить не собирались, чтобы `try` оставался коротким.
  `finally` — как в JS: выполняется всегда, даже после `return`.
```

```walk
- code: price = float("бесплатно")
  note: float не может прочитать строку и бросает ValueError. Остаток блока try пропускается.
- code: |
    except ValueError as error:
        print("Ошибка:", error)
        return None
  note: Тип подходит — заходим в except. В error лежит само исключение, print показывает его сообщение.
- code: |
    finally:
        print("Проверка закончена")
  note: Перед тем как функция действительно вернёт None, выполняется finally.
- code: |
    else:
        print("Цена прочитана")
  note: Блок else при ошибке не выполняется — он только для «всё прошло хорошо».
```

:::note Исключение — это объект
`error` в `except ValueError as error` — обычный объект: `str(error)` даёт сообщение,
`type(error).__name__` — имя типа. После блока `except` имя `error` удаляется,
так что сохраните его в другую переменную, если оно нужно дальше.
:::

```exercise
id: to-number
type: code
title: Строка в число
prompt: |
  Напишите функцию `to_number(text)`:

  - если строка — целое число, вернуть `int` (`"12"` → `12`, `" 7 "` → `7`);
  - иначе, если это дробное число, вернуть `float` (`"12.5"` → `12.5`, `"1e3"` → `1000.0`);
  - иначе вернуть `None`.

  Не проверяйте строку заранее — пусть `int()` и `float()` сами решат, число ли это.
starter: |
  def to_number(text):
      ...
solution: |
  def to_number(text):
      try:
          return int(text)
      except ValueError:
          pass
      try:
          return float(text)
      except ValueError:
          return None
check: |
  cases = [("12", 12), (" 7 ", 7), ("-3", -3), ("12.5", 12.5), ("1e3", 1000.0), ("абв", None), ("", None)]
  for text, expected in cases:
      result = to_number(text)
      assert result == expected and type(result) is type(expected), (
          f"to_number({text!r}): ожидали {expected!r}, получили {result!r}"
      )
hints:
  - "Сначала попробуйте `int(text)` в `try`. Если вылетел `ValueError`, переходите к `float`."
  - "Второй `try` можно написать после первого (в первом `except` — `pass`) или внутри первого `except`."
  - "`try: return int(text)` / `except ValueError: pass`, затем `try: return float(text)` / `except ValueError: return None`."
explain: |
  `int("12.5")` бросает `ValueError`, мы его ловим и пробуем `float`. Если и `float` не
  справился, возвращаем `None`. Проверки «похоже ли на число» делают сами `int` и `float` —
  они точно знают свои правила (пробелы, знак, экспонента).
```

```exercise
id: predict-finally
type: predict
title: Кто напечатает первым
prompt: Что напечатает этот код?
code: |
  def check(text):
      try:
          number = int(text)
      except ValueError:
          print("except")
          return "плохо"
      else:
          print("else")
          return "хорошо"
      finally:
          print("finally")

  print(check("10"))
  print(check("десять"))
answer: |
  else
  finally
  хорошо
  except
  finally
  плохо
explain: |
  Без ошибки работают `try` → `else` → `finally`, с ошибкой — `try` → `except` → `finally`.
  `return` внутри `else` и `except` не мешает: `finally` выполняется до того, как функция
  на самом деле вернёт значение, поэтому «finally» печатается раньше результата.
```

## Итог
- `try` / `except Тип as error` / `else` / `finally` — как `try` / `catch` / `finally`, но тип указан сразу.
- `else` выполняется, только если ошибки не было; `finally` — всегда.
- Держите `try` коротким: только строки, которые действительно могут упасть.

# Ловите конкретное исключение {#catch-specific}

## Зачем это
`except:` без типа ловит всё подряд — и «три» вместо 3, и вашу опечатку. Баг прячется,
а программа делает вид, что всё в порядке.

## Как это устроено
Посмотрите, как голый `except` скрывает опечатку:

```python
def get_price(prices, item):
    try:
        return prices[itme]  # опечатка: itme вместо item
    except:
        return 0

print(get_price({"чай": 120}, "чай"))  # 0, хотя чай стоит 120
```

`itme` не существует — это `NameError`, но `except:` его проглотил. С `except KeyError:`
программа сразу упала бы и показала опечатку. Правило простое: ловите только те исключения,
которые ожидаете и умеете обработать.

Исключения образуют иерархию. `except` ловит указанный класс и всех его наследников:

```text
BaseException
├── KeyboardInterrupt      (Ctrl+C)
├── SystemExit             (sys.exit())
└── Exception              (все «обычные» ошибки)
    ├── ArithmeticError
    │   └── ZeroDivisionError
    ├── LookupError
    │   ├── IndexError
    │   └── KeyError
    ├── TypeError
    ├── ValueError
    │   └── json.JSONDecodeError
    └── ...
```

Голый `except:` ловит даже `KeyboardInterrupt` — программу нельзя остановить по Ctrl+C.
`except Exception:` чуть лучше, но тоже ловит опечатки. Его оставляют для самого верхнего
уровня: записать ошибку в журнал и продолжить. Так делает, например, сам Django: любое
непойманное исключение во view превращается в страницу «500».

Несколько `except` подряд и кортеж типов:

```python
def parse_item(data):
    try:
        return data["title"], int(data["qty"])
    except KeyError as error:
        print("Нет поля:", error)
    except (ValueError, TypeError):
        print("Количество — не число:", data["qty"])
    return None

print(parse_item({"title": "Чай", "qty": "2"}))
print(parse_item({"title": "Чай"}))
print(parse_item({"title": "Чай", "qty": "много"}))
```

```vs
python: |
  import json

  try:
      data = json.loads("{oops}")
  except json.JSONDecodeError as error:
      print("Плохой JSON:", error.msg)
js: |
  try {
    const data = JSON.parse("{oops}");
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    console.log("Плохой JSON:", error.message);
  }
note: |
  В JS `catch` ловит всё, и нужный тип отбирают вручную через `instanceof`, а остальное
  перебрасывают дальше. В Python этот фильтр встроен в синтаксис: всё, что не подошло
  ни под один `except`, само летит дальше.
```

:::trap Порядок except важен
Python проверяет блоки `except` сверху вниз и заходит в первый подходящий. Если первым
стоит `except Exception:`, до `except KeyError:` дело никогда не дойдёт. Конкретные типы
пишите выше общих.
:::

```exercise
id: fix-bare-except
type: fix
title: Количество в заказе
prompt: |
  Функция `get_quantity(order)` должна возвращать количество товара как `int`:
  в `order["qty"]` может лежать число или строка вроде `"3"`.

  - Если поля `qty` нет — вернуть `0`.
  - Если там не число (`"много"`) — это ошибка в данных, прятать её нельзя:
    пусть `ValueError` вылетает наружу.

  Сейчас функция всегда возвращает 0. Найдите причину и исправьте.
starter: |
  def get_quantity(order):
      try:
          return int(ordr["qty"])
      except:
          return 0
solution: |
  def get_quantity(order):
      try:
          return int(order["qty"])
      except KeyError:
          return 0
check: |
  result = get_quantity({"qty": "3"})
  assert result == 3, f"Для {{'qty': '3'}} ожидали 3, получили {result!r}"
  result = get_quantity({"qty": 5})
  assert result == 5, f"Для {{'qty': 5}} ожидали 5, получили {result!r}"
  result = get_quantity({"title": "чай"})
  assert result == 0, f"Если поля qty нет, ожидали 0, получили {result!r}"
  try:
      result = get_quantity({"qty": "много"})
  except ValueError:
      pass
  else:
      raise AssertionError(
          f"Для {{'qty': 'много'}} ожидали ValueError, а функция вернула {result!r}: ошибка проглочена"
      )
hints:
  - "Уберите на время `try`/`except` и запустите функцию: какая ошибка на самом деле возникает?"
  - "Там опечатка в имени переменной (`NameError`), а голый `except:` её прятал. Ловить нужно только отсутствие ключа."
  - "`return int(order[\"qty\"])` внутри `try`, а вместо `except:` — `except KeyError:`."
explain: |
  Голый `except:` ловил `NameError` от опечатки `ordr`, поэтому функция всегда возвращала 0.
  `except KeyError` обрабатывает только ожидаемый случай «поля нет», а `ValueError` от
  `int("много")` и любые баги в коде пролетают наружу и сразу видны.
```

```exercise
id: quiz-bare-except
type: quiz
title: Чем плох голый except
prompt: Чем опасен `except:` без указания типа? Выберите все верные ответы.
options:
  - "Он ловит и опечатки (NameError), и другие баги — программа молча работает неправильно"
  - "Он работает заметно медленнее, чем except ValueError"
  - "Он ловит даже KeyboardInterrupt (Ctrl+C) и SystemExit"
  - "Python его запрещает: код с ним не запустится"
answer: [0, 2]
explain: |
  Голый `except:` эквивалентен `except BaseException:` — под него попадает вообще всё,
  включая Ctrl+C и `sys.exit()`. Синтаксически он разрешён и на скорость не влияет, но
  прячет баги. Ловите конкретные типы: `except KeyError:`, `except (ValueError, TypeError):`.
```

## Итог
- Ловите только ожидаемые исключения: `except KeyError:`, `except (ValueError, TypeError):`.
- Голый `except:` прячет баги и даже Ctrl+C; `except Exception:` — только на самом верхнем уровне.
- `except` ловит класс и всех наследников, блоки проверяются сверху вниз.

# raise и свои исключения {#raise}

## Зачем это
Ваша функция тоже должна уметь сказать «так нельзя»: списать со склада больше, чем есть,
или оформить заказ на ноль штук. Для этого исключение выбрасывают сами — `raise`.

## Как это устроено
`raise` прерывает функцию и отправляет исключение вверх, пока его кто-нибудь не поймает.

```python
def withdraw(stock, qty):
    if qty <= 0:
        raise ValueError(f"Количество должно быть больше нуля, а не {qty}")
    if qty > stock:
        raise ValueError(f"На складе {stock}, нельзя списать {qty}")
    return stock - qty

print(withdraw(10, 3))
try:
    withdraw(10, 0)
except ValueError as error:
    print("Отказ:", error)
```

Встроенных типов не всегда хватает. Своё исключение — это класс-наследник `Exception`.
Про классы подробно поговорим в главе 6, здесь достаточно одной строки `class Имя(Exception):`.

```vs
python: |
  class ShopError(Exception):
      """Любая ошибка магазина."""

  class OutOfStockError(ShopError):
      pass

  def withdraw(stock, qty):
      if qty > stock:
          raise OutOfStockError(f"На складе {stock}, нужно {qty}")
      return stock - qty

  try:
      withdraw(2, 5)
  except OutOfStockError as error:
      print("Нет товара:", error)
js: |
  class ShopError extends Error {
    constructor(message) {
      super(message);
      this.name = "ShopError";
    }
  }
  class OutOfStockError extends ShopError {
    constructor(message) {
      super(message);
      this.name = "OutOfStockError";
    }
  }

  function withdraw(stock, qty) {
    if (qty > stock) throw new OutOfStockError(`На складе ${stock}, нужно ${qty}`);
    return stock - qty;
  }
note: |
  `raise` — это `throw`, а `new` не нужен: класс вызывают как функцию. Конструктор и
  `this.name` писать не надо — сообщение и имя класса Python возьмёт сам. Выбросить можно
  только исключение: строку или число, как `throw "oops"` в JS, — нельзя.
  Общий родитель `ShopError` позволяет поймать все ошибки магазина одним `except ShopError`.
```

Свой тип полезен тем, что его можно поймать отдельно от чужих: `except OutOfStockError`
не перехватит случайный `KeyError` из соседней строки.

Внутри `except` можно перебросить исключение дальше — просто `raise` без аргументов:

```python static
try:
    process(order)
except KeyError:
    print("В заказе не хватает поля")  # записали в журнал...
    raise                              # ...и отправили исключение дальше как есть
```

Если ошибку одного уровня нужно превратить в ошибку другого, пишут `raise … from …`:
новое исключение запоминает исходное как причину.

```vs
python: |
  import json

  class ConfigError(Exception):
      pass

  def load_config(text):
      try:
          return json.loads(text)
      except json.JSONDecodeError as error:
          raise ConfigError("Настройки магазина повреждены") from error

  try:
      load_config("{debug: true}")
  except ConfigError as error:
      print(error)
      print("Причина:", error.__cause__)
js: |
  class ConfigError extends Error {}

  function loadConfig(text) {
    try {
      return JSON.parse(text);
    } catch (error) {
      throw new ConfigError("Настройки магазина повреждены", { cause: error });
    }
  }
note: |
  Прямой аналог `{ cause: error }` в JS. Причина хранится в `error.__cause__`, а в
  трассировке Python покажет обе ошибки с фразой
  «The above exception was the direct cause of the following exception».
  Вызывающему коду достаточно знать про `ConfigError`, но при отладке видно, что сломался JSON.
```

```exercise
id: reserve
type: code
title: Резерв товара
prompt: |
  Есть исключение `OutOfStockError`. Допишите функцию `reserve(stock, item, qty)`.
  `stock` — словарь «товар → остаток». Функция уменьшает остаток товара на `qty`
  и возвращает новый остаток.

  - Если `qty` меньше 1 — выбросить `ValueError`.
  - Если товара нет в словаре или его меньше, чем `qty`, — выбросить `OutOfStockError`
    с сообщением, где есть название товара. Словарь при этом не меняется.
starter: |
  class OutOfStockError(Exception):
      pass

  def reserve(stock, item, qty):
      stock[item] -= qty
      return stock[item]
solution: |
  class OutOfStockError(Exception):
      pass

  def reserve(stock, item, qty):
      if qty < 1:
          raise ValueError(f"Количество должно быть не меньше 1, а не {qty}")
      available = stock.get(item, 0)
      if available < qty:
          raise OutOfStockError(f"{item}: есть {available}, нужно {qty}")
      stock[item] = available - qty
      return stock[item]
check: |
  assert issubclass(OutOfStockError, Exception), "OutOfStockError должен наследоваться от Exception"

  stock = {"чай": 5, "кофе": 1}
  result = reserve(stock, "чай", 2)
  assert result == 3, f"reserve(stock, 'чай', 2) при остатке 5: ожидали 3, получили {result!r}"
  assert stock["чай"] == 3, f"Остаток чая в словаре должен стать 3, а он {stock['чай']!r}"
  result = reserve(stock, "кофе", 1)
  assert result == 0, f"Последнюю пачку кофе можно забрать: ожидали 0, получили {result!r}"

  for bad_qty in (0, -1):
      try:
          reserve(stock, "чай", bad_qty)
      except ValueError:
          pass
      else:
          raise AssertionError(f"Для qty={bad_qty} ожидали ValueError")

  for item, qty in (("чай", 10), ("сахар", 1)):
      before = dict(stock)
      try:
          reserve(stock, item, qty)
      except OutOfStockError as error:
          assert item in str(error), f"В сообщении ошибки должно быть название товара «{item}», а там: {str(error)!r}"
      except Exception as error:
          raise AssertionError(
              f"reserve(stock, {item!r}, {qty}): ожидали OutOfStockError, получили {type(error).__name__}"
          )
      else:
          raise AssertionError(f"reserve(stock, {item!r}, {qty}): ожидали OutOfStockError")
      assert stock == before, f"При ошибке словарь не должен меняться: был {before}, стал {stock}"
hints:
  - "Сначала проверки, потом изменение словаря: если что-то не так — `raise`, и до изменения дело не дойдёт."
  - "Остаток удобно взять через `stock.get(item, 0)`: для неизвестного товара это 0, и он попадёт в ту же проверку «мало»."
  - "`if qty < 1: raise ValueError(...)`, затем `available = stock.get(item, 0)` и `if available < qty: raise OutOfStockError(f\"{item}: ...\")`."
explain: |
  `raise` останавливает функцию, поэтому все проверки стоят до строки, которая меняет
  словарь, — при ошибке он остаётся прежним. `stock.get(item, 0)` сводит «товара нет» и
  «товара мало» к одной проверке, а свой тип исключения позволяет вызывающему коду
  отличить «нет на складе» от любых других ошибок.
```

```exercise
id: predict-except-order
type: predict
title: Кто поймает
prompt: Что напечатает этот код?
code: |
  class ShopError(Exception):
      pass

  class OutOfStockError(ShopError):
      pass

  def buy(item):
      if item == "чай":
          raise OutOfStockError("чай закончился")
      if item == "кофе":
          raise ShopError("кофе не продаём")
      return f"{item}: куплено"

  for item in ["хлеб", "чай", "кофе"]:
      try:
          print(buy(item))
      except ShopError as error:
          print("Ошибка магазина:", error)
      except OutOfStockError as error:
          print("Нет на складе:", error)
answer: |
  хлеб: куплено
  Ошибка магазина: чай закончился
  Ошибка магазина: кофе не продаём
explain: |
  `OutOfStockError` — наследник `ShopError`, поэтому первый же блок `except ShopError`
  ловит и его. До `except OutOfStockError` очередь не доходит никогда. Чтобы он работал,
  его нужно поставить выше общего.
```

## Итог
- `raise ValueError("…")` выбрасывает исключение; `raise` без аргументов внутри `except` перебрасывает пойманное.
- Своё исключение — `class MyError(Exception): pass`; общий родитель группирует родственные ошибки.
- `raise New(...) from error` сохраняет причину, как `{ cause }` в JS.

# Сначала сделать, потом разбираться {#eafp}

## Зачем это
Проверять всё заранее или пробовать и ловить ошибку? В Python на этот счёт есть устоявшийся
стиль, и его стоит знать, чтобы читать чужой код и писать в том же духе.

## Как это устроено
Два подхода называют аббревиатурами:

- **LBYL** (look before you leap, «посмотри, прежде чем прыгать») — сначала проверяем, потом делаем;
- **EAFP** (easier to ask forgiveness than permission, «проще извиниться, чем спросить разрешения») —
  сразу делаем и ловим исключение, если не вышло.

```python
stock = {"чай": 5, "кофе": 0}

# LBYL: проверяем заранее
if "сахар" in stock:
    print(stock["сахар"])
else:
    print("сахара нет")

# EAFP: пробуем и ловим
try:
    print(stock["сахар"])
except KeyError:
    print("сахара нет")

# Для словаря есть способ короче
print(stock.get("сахар", 0))
```

В Python чаще пишут EAFP, и вот почему:

- **Проверка может не совпасть с действием.** `"-5".isdigit()` — `False`, хотя `int("-5")`
  работает. А `"²".isdigit()` — `True`, хотя `int("²")` падает. Сама операция знает свои
  правила точнее любой проверки.
- **Мир меняется между проверкой и действием.** Проверили, что файл есть, а через мгновение
  его удалили. Это называется гонкой (race condition); `try` её не боится.
- **Счастливый путь без лишних `if`.** Основной код читается сверху вниз, а редкие случаи
  собраны в `except`.

LBYL уместен, когда проверка дешёвая и точная: `if not items:`, `if key in d:`, `d.get(key)`.

```vs
python: |
  book = {"title": "Дюна", "author": {"name": "Фрэнк Герберт"}}

  name = book.get("author", {}).get("name", "неизвестен")
  print(name)

  try:
      year = book["year"]
  except KeyError:
      year = "не указан"
  print(year)
js: |
  const book = { title: "Дюна", author: { name: "Фрэнк Герберт" } };

  const name = book.author?.name ?? "неизвестен";
  console.log(name);

  const year = book.year ?? "не указан";
  console.log(year);
note: |
  В JS обращение к несуществующему полю даёт `undefined`, поэтому там привыкли к `?.` и `??`.
  В Python таких операторов нет: обращение по ключу либо работает, либо бросает `KeyError`.
  Для словарей «мягкий» вариант — `.get(ключ, по_умолчанию)`, для остального — `try`/`except`
  или явная проверка `if x is not None`.
```

```exercise
id: parse-numbers
type: code
title: Числа из анкеты
prompt: |
  Напишите функцию `parse_numbers(items)`: она получает список строк и возвращает список
  целых чисел из тех строк, которые `int()` может прочитать. Остальные строки пропускаются.

  Например, `parse_numbers(["3", "много", "-5", " 7 "])` → `[3, -5, 7]`.

  Сделайте в стиле EAFP: не проверяйте строку заранее, а пробуйте `int()`.
starter: |
  def parse_numbers(items):
      result = []
      for item in items:
          if item.isdigit():
              result.append(int(item))
      return result
solution: |
  def parse_numbers(items):
      result = []
      for item in items:
          try:
              result.append(int(item))
          except ValueError:
              pass
      return result
check: |
  cases = [
      (["3", "много", "-5", " 7 "], [3, -5, 7]),
      (["²", "10"], [10]),
      (["1.5", "abc", ""], []),
      ([], []),
  ]
  for items, expected in cases:
      result = parse_numbers(items)
      assert result == expected, f"parse_numbers({items!r}): ожидали {expected!r}, получили {result!r}"
hints:
  - "`isdigit()` не узнаёт `-5` и `\" 7 \"`, зато пропускает `²`. Пусть решает сам `int()`."
  - "Внутри цикла: `try` с `result.append(int(item))`, а в `except ValueError:` — пропуск."
  - "`try: result.append(int(item))` / `except ValueError: pass`."
explain: |
  `int()` сам знает, что считать числом: пробелы по краям и знак минус — можно, `²` и `1.5` —
  нельзя. Ловим только `ValueError`, поэтому если в список случайно попадёт `None`
  (это `TypeError`), ошибка не спрячется.
```

```exercise
id: quiz-eafp
type: quiz
title: Почему не проверить заранее
prompt: |
  Программа проверяет `os.path.exists(path)`, а затем открывает файл. Иногда она всё равно
  падает с `FileNotFoundError`. Почему, и что посоветует стиль EAFP?
options:
  - "Между проверкой и открытием файл успели удалить или переместить; EAFP — сразу открывать файл в try и ловить FileNotFoundError"
  - "os.path.exists работает неправильно; нужно проверять дважды"
  - "Это баг Python; EAFP советует перезапустить программу"
  - "Нужно поймать все исключения голым except"
answer: 0
explain: |
  Это гонка: проверка и действие разнесены во времени, а мир между ними меняется.
  `try: open(path)` / `except FileNotFoundError:` проверяет и действует одной операцией,
  и ловит ровно ту ошибку, которую мы ждём.
```

## Итог
- EAFP: делайте и ловите конкретное исключение; LBYL: проверяйте заранее — когда проверка дешёвая и точная.
- Для словарей вместо `?.` и `??` — `.get(ключ, по_умолчанию)`.
- Операция сама точнее знает свои правила, чем проверка вроде `isdigit()`.

# Модули и пакеты {#modules}

## Зачем это
Когда кода больше одного экрана, его раскладывают по файлам. Каждый файл `.py` в Python —
модуль, а папка с модулями — пакет. Django-проект целиком состоит из пакетов, поэтому
их устройство стоит понять сразу.

## Как это устроено
Пусть проект магазина выглядит так:

```text
shop/
├── main.py
└── catalog/
    ├── __init__.py
    ├── prices.py
    └── stock.py
```

```python static
# catalog/prices.py
VAT = 0.2

def with_vat(price):
    return round(price * (1 + VAT), 2)
```

```python static
# main.py
import catalog.prices                   # весь модуль: catalog.prices.with_vat(100)
from catalog.prices import with_vat     # одно имя: with_vat(100)
from catalog import prices as p         # модуль под коротким именем: p.VAT

print(catalog.prices.with_vat(100), with_vat(100), p.VAT)
```

```vs
python: |
  import math
  from math import sqrt, pi
  import datetime as dt
  from collections import Counter

  print(math.floor(2.7), sqrt(16), round(pi, 2))
  print(dt.date(2026, 5, 14))
  print(Counter("мама"))
js: |
  import * as math from "./math.js";
  import { sqrt, PI } from "./math.js";
  import * as dt from "./datetime.js";
  import { Counter } from "./collections.js";
note: |
  `import math` даёт объект модуля, как `import * as math`. `from math import sqrt` — как
  именованный импорт `{ sqrt }`. Слова `export` нет: импортировать можно всё, что определено
  на верхнем уровне модуля. Имена с `_` в начале по соглашению считаются внутренними.
  Default-экспорта нет. Путь пишется через точки, без расширения `.py`, и ищется не от
  текущего файла, а от корня проекта (точнее, от папок из списка `sys.path`).
```

Внутри пакета можно импортировать соседей относительно: `from . import stock` или
`from .prices import with_vat` — точка означает «этот пакет».

**`__init__.py`** делает папку пакетом и выполняется при первом импорте пакета. Чаще всего он
пустой. В нём можно «поднять» имена наверх: строка `from .prices import with_vat` в
`catalog/__init__.py` позволит писать `from catalog import with_vat` — как `index.js`,
который реэкспортирует содержимое папки. Python умеет импортировать и папки без
`__init__.py`, но в Django-проектах его кладут всегда: например, папку `migrations` без него
Django просто не увидит.

Важная деталь: при первом импорте Python выполняет файл модуля целиком, сверху вниз,
и кладёт результат в кэш `sys.modules`. Повторный `import` берёт модуль из кэша. Это
можно увидеть прямо здесь: пример создаёт пакет в папке `/tmp` и импортирует его.

```python
import sys
from pathlib import Path

folder = Path("/tmp/lab/catalog")
folder.mkdir(parents=True, exist_ok=True)
(folder / "__init__.py").write_text("", encoding="utf-8")
(folder / "prices.py").write_text(
    'print("Загружаю prices, __name__ =", __name__)\n'
    "VAT = 0.2\n"
    "\n"
    "def with_vat(price):\n"
    "    return round(price * (1 + VAT), 2)\n",
    encoding="utf-8",
)

# Служебное для тренажёра: где искать модули и забыть прошлый запуск
if "/tmp/lab" not in sys.path:
    sys.path.insert(0, "/tmp/lab")
for name in ["catalog", "catalog.prices"]:
    sys.modules.pop(name, None)

from catalog.prices import with_vat
import catalog.prices  # модуль уже загружен — второй раз «Загружаю» не напечатается

print(with_vat(100))
print(catalog.prices.VAT)
print("А здесь __name__ =", __name__)
```

`Path(...).write_text(...)` записывает строку в файл одной командой; о файлах подробнее —
в главе 7.

У каждого модуля есть переменная `__name__`. Если файл запустили напрямую
(`python prices.py`), она равна `"__main__"`, а если импортировали — имени модуля. На этом
построен привычный приём:

```vs
python: |
  def with_vat(price):
      return round(price * 1.2, 2)

  if __name__ == "__main__":
      # Выполнится только при запуске файла напрямую: python prices.py
      print(with_vat(100))
js: |
  function withVat(price) {
    return Math.round(price * 1.2 * 100) / 100;
  }

  // CommonJS: файл запущен напрямую, а не подключён через require
  if (require.main === module) {
    console.log(withVat(100));
  }
note: |
  Без этой проверки код «для запуска» — тестовые `print`, старт сервера — выполнялся бы
  при каждом импорте модуля. В тренажёре ваш код работает как главный модуль, поэтому
  `__name__` здесь равно `"__main__"`, и блок выполняется.
```

:::trap Не называйте файлы как модули стандартной библиотеки
Файл `json.py` или `random.py` в папке проекта перекроет стандартный модуль: `import json`
загрузит ваш файл, и появится загадочное `AttributeError: module 'json' has no attribute 'loads'`.
Python ищет модули сначала рядом с запускаемым файлом.
:::

```exercise
id: quiz-import
type: quiz
title: Как импортировать
prompt: |
  В проекте есть файл `shop/catalog/prices.py` с функцией `with_vat`. Как импортировать её
  в файле `shop/main.py` (запускается из папки `shop`)?
options:
  - "from catalog.prices import with_vat"
  - "import { with_vat } from \"./catalog/prices\""
  - "from catalog/prices.py import with_vat"
  - "import with_vat from catalog.prices"
answer: 0
explain: |
  Путь к модулю пишется через точки и без `.py`: `catalog.prices`. Синтаксис
  `from модуль import имя` — аналог именованного импорта `{ имя }`, а
  default-импорта (`import x from`) в Python нет.
```

```exercise
id: predict-module-once
type: predict
title: Сколько раз загрузится модуль
prompt: |
  Первые строки создают файл `greet.py` и готовят тренажёр. Что напечатает код?
code: |
  import sys
  from pathlib import Path

  Path("/tmp/lab_greet").mkdir(exist_ok=True)
  Path("/tmp/lab_greet/greet.py").write_text(
      'print("greet загружен как", __name__)\n'
      "def hello(name):\n"
      '    return f"Привет, {name}"\n'
      'if __name__ == "__main__":\n'
      '    print(hello("тест"))\n',
      encoding="utf-8",
  )
  if "/tmp/lab_greet" not in sys.path:
      sys.path.insert(0, "/tmp/lab_greet")
  sys.modules.pop("greet", None)

  import greet
  import greet
  from greet import hello

  print(hello("Аня"))
  print(__name__)
answer: |
  greet загружен как greet
  Привет, Аня
  __main__
explain: |
  Модуль выполняется один раз — при первом импорте; дальше Python берёт его из `sys.modules`.
  Внутри импортированного модуля `__name__` равно его имени (`greet`), поэтому блок
  `if __name__ == "__main__"` не сработал. А в нашем коде, который запущен напрямую,
  `__name__` равно `"__main__"`.
```

## Итог
- Файл `.py` — модуль, папка с `__init__.py` — пакет; путь пишется через точки: `from catalog.prices import with_vat`.
- `export` и default-экспорта нет; `_имя` — внутреннее по соглашению.
- Модуль выполняется один раз при первом импорте; `if __name__ == "__main__":` — код только для прямого запуска.

# Стандартная библиотека {#stdlib}

## Зачем это
Про Python говорят «батарейки в комплекте» (batteries included): JSON, математика,
случайные числа, даты, счётчики уже есть, без `npm install`. Четыре модуля из этого урока
встречаются почти в каждом проекте.

## Как это устроено
**json** — превращает Python-данные в JSON-строку и обратно.

```vs
python: |
  import json

  order = {"товар": "чай", "qty": 2, "gift": None, "paid": True}
  text = json.dumps(order, ensure_ascii=False)
  print(text)
  print(json.loads(text)["qty"])
  print(json.dumps(order, ensure_ascii=False, indent=2))
js: |
  const order = { товар: "чай", qty: 2, gift: null, paid: true };
  const text = JSON.stringify(order);
  console.log(text);
  console.log(JSON.parse(text).qty);
  console.log(JSON.stringify(order, null, 2));
note: |
  `dumps` (dump string) — это `JSON.stringify`, `loads` — `JSON.parse`. `None` становится
  `null`, `True` — `true`, кортеж — массивом. По умолчанию `dumps` заменяет кириллицу на
  `\u0447…` — это валидный JSON, но читать его неудобно. `ensure_ascii=False` оставляет
  буквы как есть.
```

**math** — округления и функции, которых нет среди встроенных:

```python
import math

print(math.ceil(23 / 10))            # 3 страницы по 10 книг для 23 книг
print(math.floor(-2.5))              # -3: вниз, а не к нулю
print(math.sqrt(16), math.pi)
print(0.1 + 0.2 == 0.3)              # False, как и в JS
print(math.isclose(0.1 + 0.2, 0.3))  # True: сравнение дробных с допуском
```

**random** — случайные числа. `random.seed(…)` задаёт начальное значение генератора:
с одним и тем же seed последовательность всегда одинакова. Это нужно в тестах и в
примерах, где результат должен повторяться.

```python
import random

random.seed(42)
print(random.randint(1, 6))                    # от 1 до 6 включительно
print(random.choice(["чай", "кофе", "сок"]))   # случайный элемент

menu = ["суп", "плов", "салат", "блины"]
print(random.shuffle(menu))                    # None: перемешивает сам список
print(menu)
print(random.sample(range(1, 50), 3))          # 3 разных числа
```

:::trap Ловушка для JS-разработчика
`random.randint(1, 6)` включает обе границы, в отличие от `range(1, 6)`. А
`random.shuffle(menu)` меняет сам список и возвращает `None` — как и `list.sort()`.
Запись `menu = random.shuffle(menu)` потеряет меню.
:::

**collections.Counter** — словарь для подсчёта:

```vs
python: |
  from collections import Counter

  orders = ["чай", "кофе", "чай", "сок", "чай", "кофе"]
  counts = Counter(orders)
  print(counts)
  print(counts.most_common(2))
  print(counts["какао"])
  counts.update(["сок", "сок"])
  print(counts["сок"])
js: |
  const orders = ["чай", "кофе", "чай", "сок", "чай", "кофе"];
  const counts = {};
  for (const o of orders) counts[o] = (counts[o] ?? 0) + 1;
  const top2 = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2);
note: |
  Counter — наследник dict: всё, что умеет словарь, умеет и он. Отличия: для отсутствующего
  ключа он возвращает 0, а не бросает `KeyError`; `most_common(n)` сразу даёт самые частые;
  `update` добавляет к счёту, а не заменяет.
```

```exercise
id: predict-json-keys
type: predict
title: Туда и обратно
prompt: Что напечатает этот код?
code: |
  import json

  data = {1: "чай", "items": ("a", "b"), "note": None}
  text = json.dumps(data, ensure_ascii=False)
  print(text)

  back = json.loads(text)
  print(back == data)
  print(back["1"], back["items"])
answer: |
  {"1": "чай", "items": ["a", "b"], "note": null}
  False
  чай ['a', 'b']
explain: |
  В JSON ключи бывают только строками, поэтому число 1 стало `"1"`. Кортежей в JSON нет —
  `("a", "b")` превратился в массив, а после `loads` — в список. Поэтому данные после
  «поездки» не равны исходным: другой ключ и список вместо кортежа.
```

```exercise
id: fill-dice
type: fill
title: Повторяемый кубик
prompt: |
  Заполните пропуски: бросьте шестигранный кубик 100 раз так, чтобы результат был
  одинаковым при каждом запуске (seed — 7), и посчитайте, какое значение выпало чаще всего.
starter: |
  import random
  from collections import ___

  random.___(7)
  rolls = [random.randint(1, ___) for _ in range(100)]
  counts = ___(rolls)
  print(counts.most_common(1))
solution: |
  import random
  from collections import Counter

  random.seed(7)
  rolls = [random.randint(1, 6) for _ in range(100)]
  counts = Counter(rolls)
  print(counts.most_common(1))
check: |
  import random as _random
  from collections import Counter as _Counter

  _random.seed(7)
  expected = [_random.randint(1, 6) for _ in range(100)]
  assert len(rolls) == 100, f"Ожидали 100 бросков, получили {len(rolls)}"
  assert all(1 <= r <= 6 for r in rolls), f"У кубика грани от 1 до 6, а в rolls есть {sorted(set(rolls))}"
  assert rolls == expected, "Броски не совпадают с ожидаемыми: проверьте random.seed(7) и границы randint(1, 6)"
  assert isinstance(counts, _Counter) and counts == _Counter(rolls), "counts должен быть Counter(rolls)"
  assert LINES and LINES[-1] == str(_Counter(expected).most_common(1)), (
      f"Ожидали вывод {_Counter(expected).most_common(1)}, получили {LINES[-1] if LINES else 'пустоту'}"
  )
hints:
  - "Счётчик живёт в модуле `collections`, а начальное значение генератора задаёт функция `seed`."
  - "Кубик шестигранный, а `randint` включает обе границы."
  - "Пропуски по порядку: `Counter`, `seed`, `6`, `Counter`."
explain: |
  `random.seed(7)` фиксирует начальное состояние генератора, поэтому сто бросков
  получаются одинаковыми при каждом запуске — проверка воспроизводит ту же
  последовательность. `randint(1, 6)` включает обе границы, а `Counter` сразу считает,
  сколько раз выпала каждая грань.
```

```exercise
id: most-popular-tag
type: code
title: Самый популярный тег
prompt: |
  Библиотека отдаёт книги JSON-строкой — списком объектов с полем `"tags"`:

  `[{"title": "Дюна", "tags": ["фантастика", "классика"]}, ...]`

  Напишите функцию `top_tags(json_text, n)`, которая возвращает список из `n` самых частых
  тегов в виде пар `(тег, сколько раз)`, от частых к редким. Используйте `json` и `Counter`.
starter: |
  import json
  from collections import Counter

  def top_tags(json_text, n):
      ...
solution: |
  import json
  from collections import Counter

  def top_tags(json_text, n):
      books = json.loads(json_text)
      counts = Counter()
      for book in books:
          counts.update(book["tags"])
      return counts.most_common(n)
check: |
  import json as _json
  books = [
      {"title": "Дюна", "tags": ["фантастика", "классика"]},
      {"title": "Солярис", "tags": ["фантастика"]},
      {"title": "Мастер и Маргарита", "tags": ["классика", "мистика", "фантастика"]},
      {"title": "Пикник на обочине", "tags": ["фантастика"]},
  ]
  text = _json.dumps(books, ensure_ascii=False)
  result = top_tags(text, 2)
  assert result == [("фантастика", 4), ("классика", 2)], (
      f"top_tags(..., 2): ожидали [('фантастика', 4), ('классика', 2)], получили {result!r}"
  )
  result = top_tags(text, 1)
  assert result == [("фантастика", 4)], f"top_tags(..., 1): ожидали [('фантастика', 4)], получили {result!r}"
  result = top_tags("[]", 3)
  assert result == [], f"Для пустого списка книг ожидали [], получили {result!r}"
  text = _json.dumps([{"title": "Букварь", "tags": ["детское"]}], ensure_ascii=False)
  result = top_tags(text, 5)
  assert result == [("детское", 1)], f"Если тегов меньше n, вернуть все: ожидали [('детское', 1)], получили {result!r}"
hints:
  - "Сначала `json.loads(json_text)` — получится список словарей."
  - "Заведите `counts = Counter()` и в цикле по книгам добавляйте теги: `counts.update(book[\"tags\"])`."
  - "В конце — `return counts.most_common(n)`."
explain: |
  `json.loads` превращает текст в список словарей, `Counter.update` прибавляет каждый тег
  к счёту, а `most_common(n)` сортирует по убыванию и отрезает первые `n` — если тегов меньше,
  просто вернёт все.
```

## Итог
- `json.dumps` / `json.loads` — как `JSON.stringify` / `JSON.parse`; для кириллицы — `ensure_ascii=False`.
- `random.seed(…)` делает «случайность» повторяемой; `randint` включает обе границы.
- `Counter` считает элементы: отсутствующий ключ — 0, `most_common(n)` — самые частые.

# pip, venv и requirements.txt {#pip-venv}

## Зачем это
Django, pytest и тысячи других библиотек не входят в стандартную библиотеку — их ставят
из PyPI (Python Package Index, аналог реестра npm). Важно понимать, куда они ставятся и как
зафиксировать версии, чтобы проект одинаково работал у вас, у коллег и на сервере.

## Как это устроено
npm ставит пакеты в `node_modules` рядом с проектом, и каждый проект изолирован сам собой.
pip по умолчанию ставит пакеты в папку `site-packages` того Python, которым он запущен, —
одну на все проекты. Если одному проекту нужен Django 5, а другому 6, они начнут мешать
друг другу.

Поэтому для каждого проекта создают виртуальное окружение (virtual environment, venv) —
папку со ссылкой на Python и собственной `site-packages`. Пока окружение включено,
`python` и `pip` работают с ним.

```bash
# Один раз на проект: создать окружение в папке .venv
python -m venv .venv

# Включить окружение (в каждом новом окне терминала)
.venv\Scripts\activate           # Windows
source .venv/bin/activate        # macOS, Linux

# Поставить пакет нужной версии и посмотреть, что стоит
python -m pip install "django==6.1.4"
python -m pip list

# Записать точные версии всего установленного
python -m pip freeze > requirements.txt

# Выключить окружение
deactivate
```

Пакеты окажутся в `.venv\Lib\site-packages\` (на Windows) или
`.venv/lib/python3.14/site-packages/` (macOS, Linux). Папку `.venv`, как и `node_modules`,
не кладут в git — её всегда можно пересоздать.

На другом компьютере проект поднимают так:

```bash
python -m venv .venv
.venv\Scripts\activate
python -m pip install -r requirements.txt   # как npm ci
```

```vs
python: |
  # static
  # requirements.txt — по одному пакету на строку, точные версии через ==
  Django==6.1.4
  django-ninja==1.8.0
  pytest==9.2.0
js: |
  // package.json — диапазоны версий; точное дерево фиксирует package-lock.json
  {
    "dependencies": { "next": "^16.0.0", "react": "^19.2.0" },
    "devDependencies": { "vitest": "^4.0.0" }
  }
note: |
  `requirements.txt` — простой список, и он же работает как lock-файл, если версии
  закреплены через `==`. Без `==` pip поставит самую свежую версию, и через месяц у коллеги
  окажется другая. `pip freeze` выводит все установленные пакеты, включая зависимости
  зависимостей, — примерно как `package-lock.json`.
```

| npm | pip |
|---|---|
| ничего: `node_modules` появляется сам | `python -m venv .venv` и `activate` |
| `npm install pkg@1.2.3` | `python -m pip install "pkg==1.2.3"` |
| `npm ci` | `python -m pip install -r requirements.txt` |
| `npm ls` | `python -m pip list` |
| `package.json` + `package-lock.json` | `requirements.txt` с `==` |

:::tip Почему python -m pip, а не просто pip
`python -m pip` гарантирует, что pip принадлежит именно тому Python, который запустит
проект. Если на компьютере несколько версий Python, голый `pip` может оказаться «чужим».
:::

:::trap PowerShell не даёт активировать окружение
Если на `.venv\Scripts\activate` PowerShell отвечает, что выполнение сценариев отключено,
разрешите локальные скрипты для своего пользователя одной командой:
`Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`. Так советует и документация Python.
:::

:::note Что ещё встретится
Современные проекты описывают в `pyproject.toml` — он ближе к `package.json`. Инструменты
`uv` и Poetry работают как npm или pnpm: сами создают окружение и lock-файл. А в
Docker-контейнере venv часто не создают вовсе: контейнер сам по себе изолированное окружение.
:::

```exercise
id: order-new-machine
type: order
title: Проект на новом компьютере
prompt: Вы склонировали Django-проект на новый компьютер с Windows. Расставьте шаги по порядку.
items:
  - "git clone … и перейти в папку проекта"
  - "python -m venv .venv"
  - ".venv\\Scripts\\activate"
  - "python -m pip install -r requirements.txt"
  - "python manage.py runserver"
explain: |
  Сначала код, потом окружение. Окружение нужно включить до установки — иначе пакеты
  уйдут в общий Python. Затем ставим точные версии из `requirements.txt` и только после
  этого запускаем сервер: без установленного Django `manage.py` не сработает.
```

```exercise
id: quiz-venv
type: quiz
title: Зачем venv
prompt: Почему в Python для проекта создают venv, а в Node ничего подобного не нужно?
options:
  - "pip по умолчанию ставит пакеты в общую папку интерпретатора, одну на все проекты; venv даёт проекту свою site-packages"
  - "Без venv pip не умеет скачивать пакеты из интернета"
  - "venv ускоряет выполнение Python-кода"
  - "venv нужен только на Windows"
answer: 0
explain: |
  npm изолирует проекты по умолчанию: всё лежит в `node_modules` рядом с `package.json`.
  pip ставит туда, где живёт сам Python, и без venv все проекты делили бы одни и те же
  версии библиотек. Виртуальное окружение — это и есть «свой node_modules» для проекта.
```

## Итог
- pip ставит пакеты в `site-packages` текущего Python, поэтому каждому проекту — своё окружение `.venv`.
- `python -m venv .venv`, затем `activate`, затем `python -m pip install …`.
- `requirements.txt` с `==` — список зависимостей и lock-файл сразу; `.venv` не кладут в git.

# Босс главы: разбор заказов {#boss}

Соберём всё вместе: JSON, свои исключения, `raise … from`, точечные `except` и `Counter`.

````exercise
id: boss-orders
type: code
boss: true
title: Разбор заказов
prompt: |
  Магазин присылает заказы JSON-строкой — списком объектов вида `{"item": "чай", "qty": 2}`.

  1. Объявите исключение `OrderError` (наследник `Exception`).
  2. Напишите функцию `summarize(text)`, которая возвращает пару `(totals, bad)`:
     - `totals` — `collections.Counter`: товар → сколько штук заказали всего;
     - `bad` — список номеров плохих заказов (нумерация с 1).

  Правила:

  - Если `text` — не JSON, выбросите `OrderError` и сохраните исходную ошибку как причину
    (`raise … from …`).
  - Заказ плохой, если в нём нет `"item"` или `"qty"`, если `int(qty)` не получается
    (`"много"`, `None`) или если `qty` меньше 1. Плохие заказы не учитываются в `totals`.
  - `qty` может прийти строкой: `"3"` — это 3.

  ```python
  totals, bad = summarize('[{"item": "чай", "qty": 2}, {"item": "сок"}, {"item": "чай", "qty": "1"}]')
  # totals == Counter({"чай": 3}), bad == [2]
  ```
starter: |
  import json
  from collections import Counter


  class OrderError(Exception):
      pass


  def summarize(text):
      ...
solution: |
  import json
  from collections import Counter


  class OrderError(Exception):
      pass


  def summarize(text):
      try:
          orders = json.loads(text)
      except json.JSONDecodeError as error:
          raise OrderError("Не удалось прочитать заказы") from error

      totals = Counter()
      bad = []
      for number, order in enumerate(orders, start=1):
          try:
              item = order["item"]
              qty = int(order["qty"])
          except (KeyError, ValueError, TypeError):
              bad.append(number)
              continue
          if qty < 1:
              bad.append(number)
              continue
          totals[item] += qty
      return totals, bad
check: |
  import json as _json
  from collections import Counter as _Counter

  assert issubclass(OrderError, Exception), "OrderError должен наследоваться от Exception"

  text = _json.dumps(
      [{"item": "чай", "qty": 2}, {"item": "кофе", "qty": "3"}, {"item": "чай", "qty": 1}],
      ensure_ascii=False,
  )
  result = summarize(text)
  assert isinstance(result, tuple) and len(result) == 2, f"summarize должна вернуть пару (totals, bad), получили {result!r}"
  totals, bad = result
  assert isinstance(totals, _Counter), f"totals должен быть Counter, получили {type(totals).__name__}"
  assert totals == _Counter({"чай": 3, "кофе": 3}), f"Ожидали чай: 3, кофе: 3, получили {dict(totals)}"
  assert bad == [], f"Все заказы хорошие, bad должен быть [], получили {bad!r}"

  text = _json.dumps(
      [
          {"item": "чай", "qty": 1},
          {"item": "сок"},
          {"qty": 4},
          {"item": "кофе", "qty": "много"},
          {"item": "кофе", "qty": None},
          {"item": "кофе", "qty": 0},
          {"item": "кофе", "qty": 2},
      ],
      ensure_ascii=False,
  )
  totals, bad = summarize(text)
  assert bad == [2, 3, 4, 5, 6], (
      f"Плохие заказы: 2 (нет qty), 3 (нет item), 4 ('много'), 5 (None), 6 (0). Ожидали [2, 3, 4, 5, 6], получили {bad!r}"
  )
  assert totals == _Counter({"чай": 1, "кофе": 2}), f"Ожидали чай: 1, кофе: 2, получили {dict(totals)}"

  totals, bad = summarize("[]")
  assert totals == _Counter() and bad == [], f"Для пустого списка ожидали (Counter(), []), получили {(totals, bad)!r}"

  try:
      summarize("[{item: чай}]")
  except OrderError as error:
      assert isinstance(error.__cause__, _json.JSONDecodeError), (
          "Сохраните причину: raise OrderError(...) from error — сейчас error.__cause__ пустой"
      )
  except Exception as error:
      raise AssertionError(f"Для текста не в формате JSON ожидали OrderError, получили {type(error).__name__}")
  else:
      raise AssertionError("Для текста не в формате JSON ожидали OrderError, а исключения не было")
hints:
  - "Разделите работу на две части: чтение JSON в своём `try` (ловим `json.JSONDecodeError`) и цикл по заказам со своим `try` для каждого."
  - "Номер заказа даст `enumerate(orders, start=1)`. Внутри цикла в `try` возьмите `order[\"item\"]` и `int(order[\"qty\"])`, а в `except (KeyError, ValueError, TypeError):` добавьте номер в `bad` и `continue`. Проверку `qty < 1` сделайте отдельным `if`."
  - "Начало: `try: orders = json.loads(text)` / `except json.JSONDecodeError as error: raise OrderError(\"Не удалось прочитать заказы\") from error`. Потом `totals = Counter()`, `bad = []`, цикл, и в конце `totals[item] += qty` и `return totals, bad`."
explain: |
  Ошибки разделены по уровням. Сломанный JSON — проблема всего запроса, поэтому
  `summarize` превращает её в свой `OrderError`, сохранив `JSONDecodeError` как причину.
  Плохой отдельный заказ — проблема строки, её ловим точечно: только `KeyError`
  (нет поля), `ValueError` и `TypeError` (не число). Опечатка в коде при этом не спряталась бы.
  `Counter` избавляет от проверки «есть ли уже такой товар»: отсутствующий ключ равен 0.
````
