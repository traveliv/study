"""Запуск кода ученика и проверок. Работает внутри Pyodide (Python в браузере).

Его вызывает JavaScript: run(code, check, options) -> JSON-строка с результатом.
Один и тот же файл используют и игра в браузере, и проверка курса в Node.
"""
import contextlib
import io
import json
import linecache
import sys
import traceback

USER_FILE = "<ваш код>"
CHECK_FILE = "<проверка>"


class InputNotSupported(RuntimeError):
    pass


def _no_input(*args, **kwargs):
    raise InputNotSupported(
        "input() в тренажёре не работает: задайте значение прямо в коде, например name = 'Аня'."
    )


def _remember_source(filename, source):
    # Чтобы в трассировке были видны строки кода, а не только номера
    linecache.cache[filename] = (len(source), None, source.splitlines(True), filename)


_CAUSE = "\nThe above exception was the direct cause of the following exception:\n\n"
_CONTEXT = "\nDuring handling of the above exception, another exception occurred:\n\n"


def _format_one(exc):
    """Одно исключение: строки кода ученика, место ошибки и сообщение.

    Кадры внутри библиотек (например, Django) сворачиваем в одну строку.
    Сообщение собираем вместе с трассировкой, как в обычном Python:
    так видны подсказки вида «Did you mean: 'print'?» и заметки add_note.
    """
    details = traceback.TracebackException(type(exc), exc, exc.__traceback__, compact=True)
    summary = details.stack  # кадры с точными позициями: так видны подчёркивания ^ и ~
    user_files = (USER_FILE, CHECK_FILE)
    keep = [i for i, fs in enumerate(summary) if fs.filename in user_files]
    if not keep:
        keep = [len(summary) - 1] if summary else []
    elif summary and keep[-1] != len(summary) - 1:
        keep.append(len(summary) - 1)
    lines = ["Traceback (most recent call last):\n"] if keep else []
    prev = None
    for i in keep:
        if prev is not None and i != prev + 1:
            lines.append(f"  ... ещё {i - prev - 1} уровн. внутри библиотек ...\n")
        lines.extend(traceback.StackSummary.from_list([summary[i]]).format())
        prev = i
    lines.extend(details.format_exception_only())
    return "".join(lines)


def _format_error(exc):
    """Трассировка по коду ученика, с цепочкой исключений, как в обычном Python."""
    if isinstance(exc, SyntaxError):
        return "".join(traceback.format_exception_only(type(exc), exc)).rstrip()
    chain = [(exc, None)]  # (исключение, разделитель перед ним)
    seen = {id(exc)}
    current = exc
    while len(chain) < 5:
        if current.__cause__ is not None:
            inner, separator = current.__cause__, _CAUSE
        elif current.__context__ is not None and not current.__suppress_context__:
            inner, separator = current.__context__, _CONTEXT
        else:
            break
        if id(inner) in seen:
            break
        chain[-1] = (current, separator)
        chain.append((inner, None))
        seen.add(id(inner))
        current = inner
    parts = []
    for item, separator in reversed(chain):
        if separator:
            parts.append(separator)
        parts.append(_format_one(item))
    return "".join(parts).rstrip()


def _compile(source, filename):
    _remember_source(filename, source)
    return compile(source, filename, "exec", dont_inherit=True)


BLANKS_NOTE = "В коде остались пропуски ___ — замените каждый нужным кодом и проверьте снова."


def _finish(code, result):
    """Готовим ответ. Если в заданиях «заполните пропуски» остались ___, говорим об этом прямо."""
    if "___" in code:
        if result["error"] and "___" in result["error"]:
            result["error"] = BLANKS_NOTE + "\n\n" + result["error"]
        if result["check_error"] and "___" in result["check_error"]:
            result["check_error"] = BLANKS_NOTE
    result["ok"] = result["error"] is None and result["check_error"] is None
    return json.dumps(result, ensure_ascii=False)


def run(code, check=None, options_json="{}"):
    options = json.loads(options_json or "{}")
    django_mode = bool(options.get("django"))
    result = {"ok": False, "stdout": "", "error": None, "check_error": None}

    if django_mode:
        import django_lab

        django_lab.setup()
        django_lab.reset()

    namespace = {
        "__name__": "lab.models" if django_mode else "__main__",
        "__builtins__": __builtins__,
        "input": _no_input,
    }
    if django_mode:
        namespace["lab"] = django_lab
    stdout = io.StringIO()

    try:
        code_obj = _compile(code, USER_FILE)
    except SyntaxError as exc:
        result["error"] = _format_error(exc)
        return _finish(code, result)

    try:
        with contextlib.redirect_stdout(stdout), contextlib.redirect_stderr(stdout):
            exec(code_obj, namespace)
    except BaseException as exc:  # SystemExit тоже ловим: тренажёр не должен «выключаться»
        result["stdout"] = stdout.getvalue()
        result["error"] = _format_error(exc)
        return _finish(code, result)

    result["stdout"] = stdout.getvalue()

    if check:
        namespace["OUTPUT"] = result["stdout"]
        namespace["SOURCE"] = code
        namespace["run_pytest"] = run_pytest
        namespace["LINES"] = [line.rstrip() for line in result["stdout"].strip().splitlines()]
        try:
            check_obj = _compile(check, CHECK_FILE)
            with contextlib.redirect_stdout(io.StringIO()):
                exec(check_obj, namespace)
        except AssertionError as exc:
            result["check_error"] = str(exc) or "Проверка не прошла."
        except BaseException as exc:
            result["check_error"] = (
                "Проверка не смогла выполниться: "
                + "".join(traceback.format_exception_only(type(exc), exc)).strip()
            )

    return _finish(code, result)


def run_pytest(source, filename="test_lab.py"):
    """Запускает pytest на коде из строки. Возвращает (код выхода, вывод pytest).

    Для главы о тестах: в проверке пишем  code, out = run_pytest(SOURCE).
    """
    import os
    import tempfile

    import pytest

    folder = tempfile.mkdtemp(prefix="lab_tests_")
    path = os.path.join(folder, filename)
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(source)
    buffer = io.StringIO()
    with contextlib.redirect_stdout(buffer), contextlib.redirect_stderr(buffer):
        exit_code = pytest.main(["-q", "-p", "no:cacheprovider", "--color=no", path])
    sys.modules.pop(filename[:-3], None)
    return int(exit_code), buffer.getvalue()
