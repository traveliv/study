---
id: cs-compilers
number: 9
title: Как код становится программой
summary: Лексер, парсер и дерево разбора, интерпретатор, байткод и стековая машина, типы, компиляция в машинный код и JIT. Босс — калькулятор с переменными, приоритетами и понятными ошибками.
part: system
---

Вы пишете `total = price * count + 100`, и через долю секунды процессор складывает числа. Между этими моментами текст проходит длинный путь: его режут на слова, собирают в дерево, превращают в команды и выполняют. По этому пути работают и Python, и компилятор C, и движок JavaScript в браузере, и даже Django-шаблоны.

В этой главе вы пройдёте весь путь своими руками: напишете лексер, парсер, интерпретатор, компилятор в байткод и проверку типов для маленького языка арифметики. А в конце соберёте всё в калькулятор.

# Путь кода {#pipeline}

## Зачем это
Сообщения `SyntaxError`, `NameError`, `TypeError` появляются на разных этапах. Понимая этапы, вы по одному виду ошибки поймёте, где искать. И перестанете удивляться, почему Python медленнее C и почему первый запуск Java-программы медленнее десятого.

## Как это устроено
Любой язык программирования проходит похожие этапы:

1. **Лексический анализ** (лексер): текст режется на **токены** — слова языка. `price * count` → имя `price`, оператор `*`, имя `count`.
2. **Синтаксический анализ** (парсер): токены собираются в **дерево разбора** (AST, abstract syntax tree) по правилам грамматики. Здесь рождается `SyntaxError`.
3. **Анализ**: проверка имён и типов. В C и Go здесь ловятся ошибки типов; в Python почти ничего не проверяется заранее.
4. **Генерация кода**: дерево превращается в команды — машинный код процессора или **байткод** виртуальной машины.
5. **Выполнение**: процессор или интерпретатор байткода выполняет команды. Здесь рождаются `NameError`, `TypeError`, `ZeroDivisionError` в Python.

По тому, когда происходит шаг 4 и кто выполняет результат, языки делятся на:

| Подход | Как работает | Примеры |
|---|---|---|
| Компиляция заранее (AOT) | весь код переводится в машинный до запуска | C, C++, Rust, Go |
| Байткод + интерпретатор | код переводится в байткод, его выполняет программа-интерпретатор | CPython, Ruby |
| Байткод + JIT | байткод интерпретируется, а «горячие» места на лету компилируются в машинный код | Java, C#, JavaScript (V8), PyPy |

Python тоже компилирует — в байткод, и сохраняет его в папках `__pycache__` в файлах `.pyc`. Посмотреть все этапы можно прямо из Python:

```python
import ast, dis

source = "total = price * count + 100"
tree = ast.parse(source)                      # этапы 1–2: текст → дерево
print(ast.dump(tree.body[0].value, indent=2))
code = compile(tree, "<урок>", "exec")        # этап 4: дерево → байткод
dis.dis(code)
```

```exercise
id: error-stage
type: quiz
title: На каком этапе
prompt: "Python выдал `NameError: name 'count' is not defined`. На каком этапе возникла ошибка?"
options:
  - На лексическом анализе
  - На синтаксическом анализе
  - При выполнении байткода
  - При компиляции в машинный код
answer: 2
explain: |
  Python не проверяет имена заранее: код с опечаткой в имени успешно разбирается и компилируется в байткод. Ошибка случается, только когда выполнение доходит до этой строки. Поэтому ошибка в редко выполняемой ветке `if` может жить в коде годами. Линтеры (`ruff`, `pyflakes`) и проверка типов (`mypy`) ловят такие ошибки до запуска.
```

## Итог
- Этапы: лексер → парсер (AST) → анализ → генерация кода → выполнение.
- AOT-компиляция (C, Go), байткод с интерпретатором (CPython), байткод с JIT (Java, V8, PyPy).
- `SyntaxError` — от парсера, `NameError` и `TypeError` в Python — при выполнении.

# Лексер {#lexer}

## Зачем это
Лексер — самый простой этап, и с него удобно начать писать свой язык, парсер конфигов или подсветку синтаксиса. Он же объясняет, почему `x=1` и `x = 1` для Python одно и то же, а `1.2.3` — ошибка.

## Как это устроено
Лексер идёт по тексту символ за символом и узнаёт «слова»:

- цифры подряд (возможно, с одной точкой) — **число**;
- буква или `_`, затем буквы, цифры, `_` — **имя**;
- `+`, `-`, `*`, `/`, `(`, `)` — **операторы**;
- пробелы пропускаются;
- всё остальное — ошибка.

```text
"3.5*(x + 12)"  →  num 3.5 | op * | op ( | name x | op + | num 12 | op )
```

Лексер не знает, правильно ли расставлены скобки: это забота парсера. Он только режет текст.

У Python есть свой лексер в стандартной библиотеке, модуль `tokenize`:

```python
import io, tokenize

src = "price = 3.5*(count + 12)  # итог"
for tok in tokenize.generate_tokens(io.StringIO(src).readline):
    if tok.string.strip():
        print(f"{tokenize.tok_name[tok.type]:<8} {tok.string!r}")
```

Лексеры часто пишут на регулярных выражениях (о них в следующей главе). Но вручную, по символам, понятнее, что происходит.

````exercise
id: tokenize
type: code
title: Лексер арифметики
prompt: |
  Напишите `tokenize(text)`: возвращает список токенов-кортежей:

  - `("num", значение)` — число: `int`, если в записи нет точки, иначе `float`;
  - `("name", "x")` — имя: начинается с буквы или `_`, дальше буквы, цифры, `_`;
  - `("op", "+")` — один из символов `+ - * / ^ ( )`.

  Пробелы пропускайте. На любом другом символе бросьте `SyntaxError` с позицией в сообщении.

  ```python
  tokenize("3.5*(x + 12)")
  # [('num', 3.5), ('op', '*'), ('op', '('), ('name', 'x'), ('op', '+'), ('num', 12), ('op', ')')]
  ```
starter: |
  def tokenize(text):
      tokens = []
      for ch in text:
          tokens.append(("op", ch))
      return tokens
solution: |
  def tokenize(text):
      tokens = []
      i = 0
      while i < len(text):
          ch = text[i]
          if ch.isspace():
              i += 1
          elif ch.isdigit() or (ch == "." and i + 1 < len(text) and text[i + 1].isdigit()):
              start = i
              while i < len(text) and (text[i].isdigit() or text[i] == "."):
                  i += 1
              word = text[start:i]
              if word.count(".") > 1:
                  raise SyntaxError(f"неверное число {word!r} в позиции {start}")
              tokens.append(("num", float(word) if "." in word else int(word)))
          elif ch.isalpha() or ch == "_":
              start = i
              while i < len(text) and (text[i].isalnum() or text[i] == "_"):
                  i += 1
              tokens.append(("name", text[start:i]))
          elif ch in "+-*/^()":
              tokens.append(("op", ch))
              i += 1
          else:
              raise SyntaxError(f"непонятный символ {ch!r} в позиции {i}")
      return tokens
check: |
  got = tokenize("3.5*(x + 12)")
  want = [("num", 3.5), ("op", "*"), ("op", "("), ("name", "x"), ("op", "+"), ("num", 12), ("op", ")")]
  assert got == want, f"Пример из условия:\n ждали    {want}\n получили {got}"
  assert type(tokenize("12")[0][1]) is int and type(tokenize("1.0")[0][1]) is float, "12 — int, 1.0 — float"
  assert tokenize("") == []
  assert tokenize("  ") == []
  assert tokenize("total_2*price") == [("name", "total_2"), ("op", "*"), ("name", "price")]
  assert tokenize("2^-x") == [("num", 2), ("op", "^"), ("op", "-"), ("name", "x")]
  assert tokenize("10/4") == [("num", 10), ("op", "/"), ("num", 4)]
  assert tokenize("цена*2") == [("name", "цена"), ("op", "*"), ("num", 2)], "Русские буквы тоже буквы: str.isalpha()"
  for bad in ["2 $ 3", "a = 1", "1.2.3"]:
      try:
          tokenize(bad)
      except SyntaxError:
          pass
      else:
          raise AssertionError(f"tokenize({bad!r}) должен бросить SyntaxError")
hints:
  - "Используйте индекс `i` и цикл `while i < len(text)`: число и имя занимают несколько символов, их нужно дочитать до конца."
  - "Для числа: запомните `start = i`, двигайте `i`, пока идут цифры и точки, затем `text[start:i]`. Больше одной точки — ошибка."
  - "`ch.isalpha()`, `ch.isdigit()`, `ch.isalnum()` и `ch.isspace()` помогут распознать вид символа."
explain: |
  Лексер — конечный автомат: в каждый момент он «внутри числа», «внутри имени» или «между словами». Подробно об автоматах в следующей главе. Обратите внимание: `-` в `2^-x` — просто оператор. Унарный это минус или бинарный, решит парсер.
````

## Итог
- Лексер режет текст на токены: числа, имена, операторы.
- Он не проверяет порядок токенов — это работа парсера.
- В Python есть модуль `tokenize`; свой лексер пишется циклом по символам.

# Парсер и дерево разбора {#parser}

## Зачем это
Почему `1 + 2 * 3` равно 7, а не 9? Где в коде записано, что умножение «сильнее» сложения? В **грамматике** и в парсере. Умение написать парсер выручает при разборе формул, фильтров поиска, конфигов и маленьких языков для своих задач.

## Как это устроено
Парсер превращает плоский список токенов в **дерево**. Для `1 + 2 * 3`:

```text
      +
     / \
    1   *
       / \
      2   3
```

Вычислять дерево нужно снизу вверх, поэтому умножение, которое глубже, выполнится раньше. Приоритет операций — это просто **форма дерева**.

Форму задаёт **грамматика**. Для арифметики:

```text
выражение  =  слагаемое  { ("+" | "-")  слагаемое }
слагаемое  =  множитель  { ("*" | "/")  множитель }
множитель  =  число | имя | "(" выражение ")"
```

`{ ... }` значит «ноль или больше раз». Каждое правило ссылается на более «сильное»: выражение состоит из слагаемых, слагаемые — из множителей. Поэтому `*` оказывается глубже в дереве.

Самый понятный способ написать парсер по такой грамматике — **рекурсивный спуск**: по функции на каждое правило. Функции вызывают друг друга так же, как правила ссылаются друг на друга. Скобки дают рекурсию: внутри множителя снова целое выражение.

Дерево будем хранить кортежами: `("num", 1)`, `("name", "x")`, `("+", левое, правое)`.

Python строит дерево по той же идее, только грамматика у него на сотни правил:

```python
import ast
print(ast.dump(ast.parse("1 + 2 * 3", mode="eval").body, indent=2))
print(ast.dump(ast.parse("(1 + 2) * 3", mode="eval").body, indent=2))
```

:::tip
Левая ассоциативность: `10 - 3 - 2` — это `(10 - 3) - 2 = 5`, а не `10 - (3 - 2) = 9`. В рекурсивном спуске её дают циклы: накапливаем левую часть и на каждом шаге делаем её левым потомком нового узла.
:::

````exercise
id: parse
type: code
title: Рекурсивный спуск
prompt: |
  Напишите `parse(tokens)` по грамматике из урока. На вход — список токенов, как из `tokenize`: `("num", 1)`, `("name", "x")`, `("op", "+")`. На выход — дерево:

  - `("num", значение)` и `("name", имя)` — листья;
  - `(оператор, левое, правое)` для `+ - * /`.

  Если выражение неполное, есть лишние токены или незакрытая скобка — `SyntaxError`.

  ```python
  # 1 + 2 * 3
  parse([("num", 1), ("op", "+"), ("num", 2), ("op", "*"), ("num", 3)])
  # ('+', ('num', 1), ('*', ('num', 2), ('num', 3)))
  ```

  В заготовке есть помощники `peek()` и `take()`.
starter: |
  def parse(tokens):
      pos = 0

      def peek():
          return tokens[pos] if pos < len(tokens) else ("end", None)

      def take():
          nonlocal pos
          tok = peek()
          pos += 1
          return tok

      def expression():
          ...

      def term():
          ...

      def factor():
          ...

      tree = expression()
      return tree
solution: |
  def parse(tokens):
      pos = 0

      def peek():
          return tokens[pos] if pos < len(tokens) else ("end", None)

      def take():
          nonlocal pos
          tok = peek()
          pos += 1
          return tok

      def expression():
          node = term()
          while peek() in (("op", "+"), ("op", "-")):
              op = take()[1]
              node = (op, node, term())
          return node

      def term():
          node = factor()
          while peek() in (("op", "*"), ("op", "/")):
              op = take()[1]
              node = (op, node, factor())
          return node

      def factor():
          kind, value = take()
          if kind in ("num", "name"):
              return (kind, value)
          if (kind, value) == ("op", "("):
              node = expression()
              if take() != ("op", ")"):
                  raise SyntaxError("ожидалась )")
              return node
          raise SyntaxError(f"неожиданный токен {value!r}")

      tree = expression()
      if peek() != ("end", None):
          raise SyntaxError(f"лишний токен {peek()[1]!r}")
      return tree
check: |
  import re
  def T(s):
      out = []
      for m in re.finditer(r"\s*(?:(\d+\.?\d*)|([A-Za-z_]\w*)|(.))", s):
          n, name, op = m.groups()
          if n: out.append(("num", float(n) if "." in n else int(n)))
          elif name: out.append(("name", name))
          elif op: out.append(("op", op))
      return out
  got = parse(T("1 + 2 * 3"))
  assert got == ("+", ("num", 1), ("*", ("num", 2), ("num", 3))), f"1 + 2 * 3: получили {got!r}"
  got = parse(T("(1 + 2) * 3"))
  assert got == ("*", ("+", ("num", 1), ("num", 2)), ("num", 3)), f"(1 + 2) * 3: получили {got!r}"
  got = parse(T("10 - 3 - 2"))
  assert got == ("-", ("-", ("num", 10), ("num", 3)), ("num", 2)), f"10 - 3 - 2 — левая ассоциативность: получили {got!r}"
  got = parse(T("a / b * c"))
  assert got == ("*", ("/", ("name", "a"), ("name", "b")), ("name", "c")), f"a / b * c: получили {got!r}"
  assert parse(T("x")) == ("name", "x")
  assert parse(T("((7))")) == ("num", 7)
  for bad in ["1 +", "(1 + 2", "1 2", ")", "", "* 3", "1 + 2)"]:
      try:
          parse(T(bad))
      except SyntaxError:
          pass
      else:
          raise AssertionError(f"parse для {bad!r} должен бросить SyntaxError")
hints:
  - "`expression`: взять `term()`, потом в цикле, пока следующий токен `+` или `-`: забрать оператор и сделать `node = (op, node, term())`. `term` — то же с `*`, `/` и `factor`."
  - "`factor`: если токен — число или имя, вернуть лист. Если `(` — разобрать `expression()` и обязательно забрать `)`. Иначе `SyntaxError`."
  - "После разбора всего выражения проверьте, что токены кончились: `peek()` должен вернуть `(\"end\", None)`."
explain: |
  Три функции, три правила грамматики — и приоритеты работают сами. Так написаны парсеры многих настоящих языков: GCC и Clang для C, парсер Go, TypeScript. Python до версии 3.9 использовал другой подход (LL(1)-таблицы), а сейчас — PEG-парсер, тоже по сути рекурсивный спуск.
````

## Итог
- Парсер строит дерево; приоритет операций — это глубина узлов в дереве.
- Грамматика описывает язык правилами; рекурсивный спуск — по функции на правило.
- Циклы в правилах дают левую ассоциативность, рекурсия — вложенные скобки.

# Интерпретатор дерева {#interpreter}

## Зачем это
Имея дерево, его можно сразу выполнить: обойти и посчитать. Так работают простые интерпретаторы, шаблонизаторы (Django templates), калькуляторы формул в таблицах и `eval` во многих языках. Это самый быстрый путь от идеи до работающего языка.

## Как это устроено
**Интерпретатор дерева** (tree-walking interpreter) — рекурсивная функция:

- лист-число — вернуть число;
- лист-имя — найти значение в **окружении** (словаре переменных), а если его нет — ошибка `NameError`;
- узел-операция — вычислить левое поддерево, правое и применить операцию.

```python
def evaluate(node, env):
    kind = node[0]
    if kind == "num":
        return node[1]
    left, right = evaluate(node[1], env), evaluate(node[2], env)
    return left + right if kind == "+" else left * right

tree = ("+", ("num", 1), ("*", ("num", 2), ("num", 3)))
print(evaluate(tree, {}))
```

Рекурсия здесь естественна: дерево рекурсивно, и функция повторяет его форму.

Минус интерпретатора дерева — скорость: на каждом узле проверки вида узла, вызов функции, распаковка кортежей. Поэтому серьёзные интерпретаторы (CPython, Ruby, Lua) сначала переводят дерево в **байткод** — об этом следующий урок.

````exercise
id: evaluate
type: code
title: Вычисляем дерево
prompt: |
  Напишите `evaluate(node, env)` для деревьев из прошлого урока: `("num", v)`, `("name", имя)` и `(op, левое, правое)` для `+ - * /`. Переменные ищите в словаре `env`; если имени нет, бросьте `NameError` с именем в сообщении. Деление — обычное `/`.

  ```python
  evaluate(("*", ("name", "price"), ("num", 3)), {"price": 10})   # 30
  ```
starter: |
  def evaluate(node, env):
      ...
solution: |
  def evaluate(node, env):
      kind = node[0]
      if kind == "num":
          return node[1]
      if kind == "name":
          if node[1] not in env:
              raise NameError(f"переменная {node[1]!r} не определена")
          return env[node[1]]
      a = evaluate(node[1], env)
      b = evaluate(node[2], env)
      if kind == "+":
          return a + b
      if kind == "-":
          return a - b
      if kind == "*":
          return a * b
      if kind == "/":
          return a / b
      raise ValueError(f"неизвестный узел {kind!r}")
check: |
  assert evaluate(("*", ("name", "price"), ("num", 3)), {"price": 10}) == 30
  t = ("-", ("-", ("num", 10), ("num", 3)), ("num", 2))
  assert evaluate(t, {}) == 5, f"(10 - 3) - 2: получили {evaluate(t, {})}"
  t = ("/", ("num", 7), ("num", 2))
  assert evaluate(t, {}) == 3.5
  t = ("+", ("name", "a"), ("*", ("name", "b"), ("name", "c")))
  assert evaluate(t, {"a": 1, "b": 2, "c": 3}) == 7
  try:
      evaluate(("+", ("num", 1), ("name", "missing")), {})
  except NameError as e:
      assert "missing" in str(e), "В сообщении NameError должно быть имя переменной"
  else:
      raise AssertionError("Для неизвестного имени нужно бросить NameError")
  try:
      evaluate(("/", ("num", 1), ("num", 0)), {})
  except ZeroDivisionError:
      pass
  else:
      raise AssertionError("Деление на ноль должно давать ZeroDivisionError")
hints:
  - "Разберите три случая по `node[0]`: `\"num\"`, `\"name\"` и всё остальное — операция."
  - "Для операции вычислите `evaluate(node[1], env)` и `evaluate(node[2], env)`, затем примените оператор из `node[0]`."
explain: |
  Двадцать строк — и у вас работающий язык формул. Таблицы вроде Excel и Google Sheets вычисляют ячейки примерно так же, плюс следят, какие ячейки от каких зависят, чтобы пересчитывать только нужное.
````

## Итог
- Интерпретатор дерева — рекурсивная функция по форме AST.
- Переменные ищутся в окружении; неизвестное имя — `NameError` при выполнении.
- Просто и наглядно, но медленно; быстрые интерпретаторы используют байткод.

# Байткод и стековая машина {#bytecode}

## Зачем это
CPython, Java, .NET и WebAssembly выполняют байткод на **стековой машине**. Разобравшись в ней, вы сможете читать вывод `dis`, поймёте, что на самом деле стоит за строкой Python, и почему `x += 1` в потоках небезопасен.

## Как это устроено
Стековая машина хранит промежуточные результаты не в регистрах, а на **стеке значений**. Команды простые:

- `PUSH 2` — положить число на стек;
- `LOAD x` — положить значение переменной;
- `ADD`, `SUB`, `MUL`, `DIV` — снять два верхних значения, положить результат.

Выражение `price * count + 100` превращается в:

```text
LOAD  price      стек: [price]
LOAD  count      стек: [price, count]
MUL              стек: [price*count]
PUSH  100        стек: [price*count, 100]
ADD              стек: [price*count + 100]
```

Заметьте: операнды идут **перед** операцией. Это обратная польская запись. Компилятор получает её обходом дерева: сначала левое поддерево, потом правое, потом сам узел.

Почему стек, а не регистры? Компилировать в стековый код очень просто (только что видели), а байткод получается компактным. Минус — больше команд, чем у регистровой машины. Lua и Dalvik (старый Android) выбрали регистровую.

Посмотрите на байткод CPython для того же выражения. Найдите `LOAD_NAME`, `BINARY_OP` и `LOAD_CONST` — это те же `LOAD`, `MUL`/`ADD` и `PUSH`:

```python
import dis
dis.dis(compile("price * count + 100", "<урок>", "eval"))
```

И маленькая стековая машина на Python:

```python
def run(code, env):
    stack = []
    for instr in code:
        op = instr[0]
        if op == "PUSH":
            stack.append(instr[1])
        elif op == "LOAD":
            stack.append(env[instr[1]])
        else:
            b, a = stack.pop(), stack.pop()      # порядок важен для - и /
            stack.append({"ADD": a + b, "SUB": a - b, "MUL": a * b, "DIV": a / b if b else None}[op])
    return stack.pop()

code = [("LOAD", "price"), ("LOAD", "count"), ("MUL",), ("PUSH", 100), ("ADD",)]
print(run(code, {"price": 250, "count": 4}))
```

````exercise
id: compile-expr
type: code
title: Компилятор в байткод
prompt: |
  Напишите `compile_expr(node)`: превращает дерево (как в прошлых уроках) в список команд стековой машины: `("PUSH", число)`, `("LOAD", имя)`, `("ADD",)`, `("SUB",)`, `("MUL",)`, `("DIV",)`.

  ```python
  compile_expr(("-", ("num", 10), ("name", "x")))
  # [('PUSH', 10), ('LOAD', 'x'), ('SUB',)]
  ```
starter: |
  OPCODES = {"+": "ADD", "-": "SUB", "*": "MUL", "/": "DIV"}

  def compile_expr(node):
      ...
solution: |
  OPCODES = {"+": "ADD", "-": "SUB", "*": "MUL", "/": "DIV"}

  def compile_expr(node):
      kind = node[0]
      if kind == "num":
          return [("PUSH", node[1])]
      if kind == "name":
          return [("LOAD", node[1])]
      return compile_expr(node[1]) + compile_expr(node[2]) + [(OPCODES[kind],)]
check: |
  import random
  got = compile_expr(("-", ("num", 10), ("name", "x")))
  assert got == [("PUSH", 10), ("LOAD", "x"), ("SUB",)], f"Пример из условия: получили {got!r}"
  t = ("+", ("*", ("name", "price"), ("name", "count")), ("num", 100))
  want = [("LOAD", "price"), ("LOAD", "count"), ("MUL",), ("PUSH", 100), ("ADD",)]
  assert compile_expr(t) == want, f"price * count + 100: получили {compile_expr(t)!r}"
  def vm(code, env):
      st = []
      for ins in code:
          if ins[0] == "PUSH": st.append(ins[1])
          elif ins[0] == "LOAD": st.append(env[ins[1]])
          else:
              b, a = st.pop(), st.pop()
              st.append({"ADD": a + b, "SUB": a - b, "MUL": a * b, "DIV": a / b}[ins[0]])
      assert len(st) == 1, "После выполнения на стеке должно остаться ровно одно значение"
      return st[0]
  def ev(n, env):
      if n[0] == "num": return n[1]
      if n[0] == "name": return env[n[1]]
      a, b = ev(n[1], env), ev(n[2], env)
      return {"+": a + b, "-": a - b, "*": a * b, "/": a / b}[n[0]]
  rnd = random.Random(9)
  def gen(d):
      if d == 0 or rnd.random() < 0.3:
          return ("num", rnd.randrange(1, 9)) if rnd.random() < 0.6 else ("name", rnd.choice("xyz"))
      return (rnd.choice("+-*/"), gen(d - 1), gen(d - 1))
  env = {"x": 2, "y": 5, "z": 7}
  for _ in range(200):
      t = gen(4)
      try:
          want = ev(t, env)
      except ZeroDivisionError:
          continue
      assert vm(compile_expr(t), env) == want, f"Для дерева {t} байткод даёт другой результат"
hints:
  - "Лист: число — `[(\"PUSH\", v)]`, имя — `[(\"LOAD\", имя)]`."
  - "Операция: код левого поддерева + код правого + одна команда операции. Порядок «левое, правое» важен для `-` и `/`."
explain: |
  Это обход дерева в порядке «потомки, потом узел» (post-order). Ровно так компилятор CPython генерирует байткод для выражений. Сравните с интерпретатором дерева: там рекурсия выполняется каждый раз при вычислении, а здесь — один раз при компиляции, дальше работает плоский быстрый цикл.
````

## Итог
- Стековая машина: операнды на стеке, команды снимают и кладут значения.
- Компиляция выражения в стековый код — обход дерева «левое, правое, узел».
- CPython выполняет именно такой байткод; `dis` его показывает.

# Типы {#types}

## Зачем это
«Статическая или динамическая типизация», «сильная или слабая» — частые темы споров о языках. За ними стоит конкретный вопрос: **когда** программа узнаёт об ошибке `"5" + 1` — до запуска, во время выполнения или никогда. От ответа зависит, сколько ошибок дойдёт до пользователей.

## Как это устроено
Две независимые оси:

- **Статическая** типизация — типы проверяются **до запуска**, компилятором (C, Go, Rust, Java, TypeScript). **Динамическая** — во время выполнения, у значений (Python, JavaScript, Ruby).
- **Сильная** типизация — язык не превращает типы молча: `"5" + 1` в Python — ошибка. **Слабая** — превращает: в JavaScript `"5" + 1` даёт `"51"`, а `"5" - 1` даёт `4`.

Python — динамический и сильный. Аннотации типов (`def f(x: int) -> int`) Python при выполнении **не проверяет**: это подсказки для людей, редакторов и проверяльщиков вроде `mypy`. Проверяльщик работает как этап «анализ» компилятора: обходит дерево и выводит тип каждого выражения, не выполняя код.

```python
def double(x: int) -> int:
    return x * 2

print(double(21))
print(double("ab"))       # аннотация не мешает: строку тоже можно умножить на 2
```

```exercise
id: hints-predict
type: predict
title: Аннотации не проверяются
code: |
  def total(price: int, count: int) -> int:
      return price * count

  print(total(3, 2))
  print(total("ха", 3))
  print(total([0], 2))
answer: |
  6
  хахаха
  [0, 0]
explain: |
  Python выполняет код как есть: строку и список можно умножить на число. Аннотации заметит только `mypy` или редактор: они подчеркнут второй и третий вызовы ещё до запуска.
```

````exercise
id: type-check
type: code
title: Проверка типов до запуска
prompt: |
  Напишите `check_types(node, types)`: выводит тип выражения, **не вычисляя** его. Узлы: `("num", v)`, `("str", s)`, `("name", имя)`, `(op, левое, правое)` для `+ - * /`. `types` — словарь «имя → тип» (`"int"`, `"float"`, `"str"`). Типы — строки `"int"`, `"float"`, `"str"`.

  Правила, как в Python:

  - число — `"int"` или `"float"` по значению; `"str"` — строка; имя — из `types`, иначе `NameError`;
  - `+ - *` для двух чисел: `"int"`, если оба `"int"`, иначе `"float"`;
  - `/` для двух чисел — всегда `"float"`;
  - `str + str` — `"str"`; `str * int` и `int * str` — `"str"`;
  - всё остальное — `TypeError`.

  ```python
  check_types(("+", ("name", "title"), ("num", 1)), {"title": "str"})   # TypeError
  ```
starter: |
  def check_types(node, types):
      ...
solution: |
  NUMERIC = ("int", "float")

  def check_types(node, types):
      kind = node[0]
      if kind == "num":
          return "float" if isinstance(node[1], float) else "int"
      if kind == "str":
          return "str"
      if kind == "name":
          if node[1] not in types:
              raise NameError(node[1])
          return types[node[1]]
      a = check_types(node[1], types)
      b = check_types(node[2], types)
      if a in NUMERIC and b in NUMERIC:
          if kind == "/":
              return "float"
          return "int" if a == b == "int" else "float"
      if kind == "+" and a == b == "str":
          return "str"
      if kind == "*" and {a, b} == {"str", "int"}:
          return "str"
      raise TypeError(f"нельзя {a} {kind} {b}")
check: |
  import random
  assert check_types(("num", 1), {}) == "int" and check_types(("num", 1.5), {}) == "float"
  assert check_types(("*", ("str", "ха"), ("num", 3)), {}) == "str"
  assert check_types(("*", ("num", 3), ("str", "ха")), {}) == "str"
  assert check_types(("/", ("num", 4), ("num", 2)), {}) == "float", "Деление чисел в Python всегда даёт float"
  assert check_types(("+", ("name", "a"), ("num", 1)), {"a": "float"}) == "float"
  for bad in [("+", ("name", "title"), ("num", 1)), ("-", ("str", "a"), ("str", "b")), ("*", ("str", "a"), ("num", 1.5)), ("*", ("str", "a"), ("str", "b")), ("/", ("str", "a"), ("num", 2))]:
      try:
          check_types(bad, {"title": "str"})
      except TypeError:
          pass
      else:
          raise AssertionError(f"Для {bad} нужно бросить TypeError")
  try:
      check_types(("name", "nope"), {})
  except NameError:
      pass
  else:
      raise AssertionError("Неизвестное имя — NameError")
  rnd = random.Random(4)
  samples = {"int": 3, "float": 2.5, "str": "ab"}
  def gen(d):
      if d == 0 or rnd.random() < 0.35:
          r = rnd.random()
          if r < 0.3: return ("num", rnd.choice([1, 2, 0.5]))
          if r < 0.5: return ("str", "x")
          return ("name", rnd.choice(["i", "f", "s"]))
      return (rnd.choice("+-*/"), gen(d - 1), gen(d - 1))
  env_t = {"i": "int", "f": "float", "s": "str"}
  env_v = {"i": 3, "f": 2.5, "s": "ab"}
  def run(n):
      if n[0] in ("num", "str"): return n[1]
      if n[0] == "name": return env_v[n[1]]
      a, b = run(n[1]), run(n[2])
      return {"+": lambda: a + b, "-": lambda: a - b, "*": lambda: a * b, "/": lambda: a / b}[n[0]]()
  checked = 0
  for _ in range(400):
      t = gen(3)
      try:
          real = type(run(t)).__name__
      except TypeError:
          real = "TypeError"
      except (ZeroDivisionError, MemoryError, OverflowError):
          continue
      try:
          mine = check_types(t, env_t)
      except TypeError:
          mine = "TypeError"
      assert mine == real, f"Дерево {t}: Python при выполнении даёт {real}, а проверка — {mine}"
      checked += 1
  assert checked > 300
hints:
  - "Рекурсия, как в интерпретаторе, только вместо значений — типы: сначала выведите типы левого и правого поддерева."
  - "Сначала разберите случай «оба числа» (`int`/`float`), потом особые случаи строк, а в конце — `raise TypeError`."
  - "`str * float` — ошибка: умножать строку можно только на `int`."
explain: |
  Проверка сравнивает ваш вывод с тем, что на самом деле делает Python, на сотнях случайных выражений. Вы написали маленький `mypy`: он находит `TypeError`, не запуская программу. Настоящие проверяльщики делают то же самое для функций, классов и обобщённых типов, и потому ловят ошибки в ветках, до которых тесты не дошли.
````

## Итог
- Статическая типизация проверяет до запуска, динамическая — при выполнении.
- Сильная типизация не превращает типы молча; Python — динамический и сильный.
- Аннотации Python не проверяются при выполнении; их проверяют `mypy` и редакторы.

# Машинный код, линковка и JIT {#native}

## Зачем это
Почему программа на C запускается без установленного компилятора, а Python-скрипту нужен интерпретатор? Что такое `.dll` и `.so`, и почему бывает «библиотека не найдена»? Почему Java и JavaScript быстрые, хотя тоже работают на байткоде? Всё это про последние этапы пути кода.

## Как это устроено
**Сборка программы на C** проходит четыре шага:

1. **препроцессор** подставляет `#include` и макросы;
2. **компилятор** превращает C в ассемблер (с оптимизациями);
3. **ассемблер** превращает ассемблер в машинный код — **объектный файл** `.o`;
4. **линковщик** склеивает объектные файлы и библиотеки в исполняемый файл, подставляя адреса функций.

Библиотеки подключаются двумя способами. **Статически** — код библиотеки копируется в программу: файл больше, зато самодостаточен (так любят делать в Go). **Динамически** — программа при запуске ищет `.so` (Linux), `.dll` (Windows), `.dylib` (macOS): файл меньше, библиотеку можно обновить отдельно, но её может не оказаться. Пакеты Python с C-расширениями (NumPy, psycopg) — это как раз динамические библиотеки, которые подгружает интерпретатор.

**JIT** (just-in-time) — компиляция во время работы программы. Интерпретатор считает, какие функции вызываются чаще, и **горячие** компилирует в машинный код, используя то, что уже видел: «в этой функции `x` всегда был целым» → можно сгенерировать быстрое сложение целых без проверок. Если предположение сломалось, машинный код выбрасывается (деоптимизация).

Так работают V8 (Chrome, Node.js), HotSpot (Java) и PyPy. Поэтому у них «прогрев»: первые секунды медленнее, потом быстрее.

Почему CPython медленный? Каждый `a + b` — это команда байткода, а за ней проверка типов обоих операндов, поиск метода сложения, создание объекта-результата. В C тот же `a + b` — одна машинная команда. CPython ускоряют постепенно: с 3.11 он **специализирует** байткод (команда `BINARY_OP` после нескольких выполнений с целыми превращается в `BINARY_OP_ADD_INT`), а в 3.13 появился экспериментальный JIT.

```exercise
id: build-order
type: order
title: Сборка программы на C
prompt: Расставьте этапы сборки `gcc main.c utils.c -o app` по порядку.
items:
  - "Препроцессор подставляет содержимое #include и раскрывает макросы"
  - Компилятор переводит C в ассемблер и оптимизирует
  - Ассемблер делает из него объектные файлы main.o и utils.o
  - Линковщик склеивает объектные файлы и библиотеки в исполняемый файл app
explain: |
  Ошибки тоже бывают разные: опечатка в коде — от компилятора, а `undefined reference to 'foo'` — от линковщика: функция объявлена, но её код не нашёлся ни в одном объектном файле или библиотеке.
```

```exercise
id: jit-quiz
type: quiz
title: Прогрев
prompt: Сервис на Java сразу после перезапуска отвечает за 80 мс, а через пару минут под нагрузкой — за 15 мс. Почему?
options:
  - База данных прогревает свои кэши, а Java ни при чём
  - JIT-компилятор успел скомпилировать горячие методы в оптимизированный машинный код
  - Java постепенно увеличивает частоту процессора
  - Сборщик мусора в начале работает в 5 раз чаще
answer: 1
explain: |
  Сначала байткод интерпретируется, а JIT собирает статистику. Горячие методы компилируются с оптимизациями под реальные данные. Кэши базы и приложения тоже прогреваются, поэтому на практике оба эффекта складываются. Из-за прогрева при выкладке новой версии трафик на неё часто подают постепенно.
```

## Итог
- Сборка C: препроцессор, компилятор, ассемблер, линковщик.
- Библиотеки бывают статические (внутри программы) и динамические (`.so`, `.dll`, ищутся при запуске).
- JIT компилирует горячий код во время работы; CPython ускоряют специализацией байткода и экспериментальным JIT.

# Босс главы: калькулятор {#boss}

Соберите всё вместе: лексер, парсер, вычисление. Калькулятор должен понимать то же, что Python, только со знаком `^` для степени.

````exercise
id: boss
type: code
boss: true
title: Калькулятор
prompt: |
  Напишите `calc(text, env=None)`: вычисляет выражение и возвращает число. Поддержите:

  - целые и дробные числа, переменные из словаря `env`;
  - `+ - * /` с обычными приоритетами и левой ассоциативностью;
  - степень `^`: сильнее умножения и **правоассоциативная**: `2^3^2 = 2^9 = 512`;
  - унарный минус: `-x`, `-(1 + 2)`, `2 * -3`. Как в Python, степень сильнее унарного минуса: `-2^2 = -4`, а `2^-1 = 0.5`;
  - скобки.

  Ошибки: синтаксис — `SyntaxError`, неизвестная переменная — `NameError`, деление на ноль — `ZeroDivisionError`.

  Грамматика, которая всё это даёт:

  ```text
  выражение = слагаемое { ("+" | "-") слагаемое }
  слагаемое = унарное { ("*" | "/") унарное }
  унарное   = "-" унарное | степень
  степень   = атом [ "^" унарное ]
  атом      = число | имя | "(" выражение ")"
  ```

  Можно вычислять прямо в функциях парсера, без отдельного дерева. Готовые `eval`, `exec`, `compile` и модуль `ast` использовать нельзя.
starter: |
  def calc(text, env=None):
      env = env or {}
      ...
solution: |
  def tokenize(text):
      tokens, i = [], 0
      while i < len(text):
          ch = text[i]
          if ch.isspace():
              i += 1
          elif ch.isdigit() or ch == ".":
              start = i
              while i < len(text) and (text[i].isdigit() or text[i] == "."):
                  i += 1
              word = text[start:i]
              if word.count(".") > 1 or word == ".":
                  raise SyntaxError(f"неверное число {word!r}")
              tokens.append(("num", float(word) if "." in word else int(word)))
          elif ch.isalpha() or ch == "_":
              start = i
              while i < len(text) and (text[i].isalnum() or text[i] == "_"):
                  i += 1
              tokens.append(("name", text[start:i]))
          elif ch in "+-*/^()":
              tokens.append(("op", ch))
              i += 1
          else:
              raise SyntaxError(f"непонятный символ {ch!r} в позиции {i}")
      return tokens

  def calc(text, env=None):
      env = env or {}
      tokens = tokenize(text)
      pos = 0

      def peek():
          return tokens[pos] if pos < len(tokens) else ("end", None)

      def take():
          nonlocal pos
          tok = peek()
          pos += 1
          return tok

      def expression():
          value = term()
          while peek() in (("op", "+"), ("op", "-")):
              if take()[1] == "+":
                  value = value + term()
              else:
                  value = value - term()
          return value

      def term():
          value = unary()
          while peek() in (("op", "*"), ("op", "/")):
              if take()[1] == "*":
                  value = value * unary()
              else:
                  value = value / unary()
          return value

      def unary():
          if peek() == ("op", "-"):
              take()
              return -unary()
          return power()

      def power():
          base = atom()
          if peek() == ("op", "^"):
              take()
              return base ** unary()
          return base

      def atom():
          kind, value = take()
          if kind == "num":
              return value
          if kind == "name":
              if value not in env:
                  raise NameError(f"переменная {value!r} не определена")
              return env[value]
          if (kind, value) == ("op", "("):
              result = expression()
              if take() != ("op", ")"):
                  raise SyntaxError("ожидалась )")
              return result
          raise SyntaxError(f"неожиданный токен {value!r}" if kind != "end" else "выражение оборвалось")

      result = expression()
      if peek() != ("end", None):
          raise SyntaxError(f"лишний токен {peek()[1]!r}")
      return result
check: |
  import math, random
  for banned in ("eval(", "exec(", "compile(", "import ast", "from ast"):
      assert banned not in SOURCE, f"Без {banned.strip('(')}: напишите разбор сами"
  cases = {
      "1 + 2 * 3": 7, "(1 + 2) * 3": 9, "10 - 3 - 2": 5, "2^3^2": 512, "-2^2": -4,
      "2^-1": 0.5, "2 * -3": -6, "-(1 + 2)": -3, "--4": 4, "7 / 2": 3.5, "0.5 + .25": 0.75,
      "x * (y - 1)": 10, "-x^2": -4, "(2^3)^2": 64, "2^3*2": 16, "1 - -1": 2,
  }
  env = {"x": 2, "y": 6}
  for expr, want in cases.items():
      got = calc(expr, env)
      assert math.isclose(got, want), f"calc({expr!r}) = {got!r}, а должно быть {want}"
  for bad in ["1 +", "(1 + 2", "2 3", "1 + * 2", "", ")", "2 ^", "1 $ 2", "1..2"]:
      try:
          calc(bad)
      except SyntaxError:
          pass
      else:
          raise AssertionError(f"calc({bad!r}) должен бросить SyntaxError")
  try:
      calc("a + 1")
  except NameError:
      pass
  else:
      raise AssertionError("Неизвестная переменная — NameError")
  try:
      calc("1 / (2 - 2)")
  except ZeroDivisionError:
      pass
  else:
      raise AssertionError("Деление на ноль — ZeroDivisionError")
  rnd = random.Random(2024)
  def gen(d):
      r = rnd.random()
      if d == 0 or r < 0.25:
          return rnd.choice([str(rnd.randrange(1, 10)), "x", "y", "1.5"])
      if r < 0.35:
          return "-" + gen(d - 1)
      if r < 0.45:
          return "(" + gen(d - 1) + ")"
      if r < 0.52:
          return "(" + gen(d - 1) + ")^" + rnd.choice(["2", "-1", "3"])
      return gen(d - 1) + " " + rnd.choice("+-*/") + " " + gen(d - 1)
  ref_env = {"x": 2, "y": 6}
  done = 0
  for _ in range(400):
      e = gen(4)
      try:
          want = eval(e.replace("^", "**"), {}, dict(ref_env))
      except ZeroDivisionError:
          continue
      got = calc(e, ref_env)
      assert math.isclose(got, want, rel_tol=1e-9), f"calc({e!r}) = {got!r}, а Python считает {want!r}"
      done += 1
  assert done > 300
hints:
  - "Возьмите лексер из урока «Лексер» и парсер из урока «Парсер», только функции пусть сразу возвращают значения, а не деревья."
  - "Унарный минус: `if peek() == (\"op\", \"-\"): take(); return -unary()`. Иначе — `power()`."
  - "Правая ассоциативность степени: после `^` вызывайте `unary()` (а через неё снова `power()`), а не цикл. Так `2^3^2` разберётся как `2^(3^2)`."
explain: |
  Проверка сравнила ваш калькулятор с самим Python на сотнях случайных выражений — и они совпали, включая коварные `-2^2` и `2^-1`. Вы прошли путь, по которому идёт любой язык: текст → токены → разбор по грамматике → вычисление.

  Отсюда легко расти: добавить функции (`sqrt(x)`), сравнения, присваивание — и получится свой маленький язык. Именно так начинались Lua и Python.
````
