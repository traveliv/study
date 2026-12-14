"""Мини-проект Django прямо в браузере (Pyodide).

Настоящий Django: настройки, приложение lab, база SQLite в памяти.
Отличия от настоящего проекта (о них рассказывают уроки):
- нет manage.py и файлов миграций: таблицы создаём функцией create_tables();
- код задачи выполняется так, будто он лежит в lab/models.py;
- адреса (urlpatterns) задаём из кода задачи функцией client().
"""
import os
import sys

_ready = False
LAB_DIR = "/home/pyodide/django_lab_project"


def _write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(text)


def setup():
    """Один раз настраивает Django. Повторный вызов ничего не делает."""
    global _ready
    if _ready:
        return
    # Приложение lab — обычный Python-пакет на «диске» Pyodide
    _write(f"{LAB_DIR}/lab/__init__.py", "")
    _write(
        f"{LAB_DIR}/lab/apps.py",
        "from django.apps import AppConfig\n\n\n"
        "class LabConfig(AppConfig):\n"
        "    name = 'lab'\n"
        "    default_auto_field = 'django.db.models.BigAutoField'\n",
    )
    _write(f"{LAB_DIR}/lab/urls.py", "urlpatterns = []\n")
    if LAB_DIR not in sys.path:
        sys.path.insert(0, LAB_DIR)

    os.environ.setdefault("NINJA_SKIP_REGISTRY", "1")
    # На всякий случай: если код запустят внутри asyncio (так умеет Pyodide), Django
    # запрещает работу с базой из асинхронного кода. В браузере один поток,
    # гонок нет, поэтому разрешаем. В настоящем проекте этот флаг не нужен.
    os.environ.setdefault("DJANGO_ALLOW_ASYNC_UNSAFE", "true")

    import django
    from django.conf import settings

    settings.configure(
        DEBUG=True,
        SECRET_KEY="lab-not-secret",
        ALLOWED_HOSTS=["*"],
        INSTALLED_APPS=[
            "django.contrib.admin",
            "django.contrib.auth",
            "django.contrib.contenttypes",
            "django.contrib.sessions",
            "django.contrib.messages",
            "lab",
        ],
        MIDDLEWARE=[
            "django.contrib.sessions.middleware.SessionMiddleware",
            "django.middleware.common.CommonMiddleware",
            "django.middleware.csrf.CsrfViewMiddleware",
            "django.contrib.auth.middleware.AuthenticationMiddleware",
            "django.contrib.messages.middleware.MessageMiddleware",
        ],
        ROOT_URLCONF="lab.urls",
        DATABASES={"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": ":memory:"}},
        TEMPLATES=[
            {
                "BACKEND": "django.template.backends.django.DjangoTemplates",
                "DIRS": [],
                "APP_DIRS": True,
                "OPTIONS": {
                    "context_processors": [
                        "django.template.context_processors.request",
                        "django.contrib.auth.context_processors.auth",
                        "django.contrib.messages.context_processors.messages",
                    ]
                },
            }
        ],
        # В браузере медленный хеш паролей мешал бы. В настоящем проекте так не делают!
        PASSWORD_HASHERS=["django.contrib.auth.hashers.MD5PasswordHasher"],
        USE_TZ=True,
        TIME_ZONE="UTC",
        LANGUAGE_CODE="ru",
        DEFAULT_AUTO_FIELD="django.db.models.BigAutoField",
        STATIC_URL="/static/",
    )
    django.setup()
    _migrate()
    _ready = True


def _migrate():
    from django.core.management import call_command

    call_command("migrate", verbosity=0, interactive=False)


def reset():
    """Перед каждым запуском: пустая база, забытые модели lab, пустые адреса."""
    from django.apps import apps
    from django.db import connection
    from django.urls import clear_url_caches

    import lab.urls
    from django.contrib import admin

    # Модели lab, зарегистрированные в админке прошлым запуском
    for model in list(admin.site._registry):
        if model._meta.app_label == "lab":
            admin.site.unregister(model)

    with connection.schema_editor() as editor:
        # Удаляем таблицы напрямую: delete_model(Book) сам удаляет и скрытую
        # таблицу связи ManyToMany, и второй раз её уже не найти.
        existing = set(connection.introspection.table_names())
        for model in apps.get_app_config("lab").get_models(include_auto_created=True):
            table = model._meta.db_table
            if table in existing:
                editor.execute(editor.sql_delete_table % {"table": editor.quote_name(table)})
                existing.discard(table)

    apps.all_models["lab"].clear()
    apps.clear_cache()

    from django.core.management import call_command

    call_command("flush", verbosity=0, interactive=False)

    lab.urls.urlpatterns = []
    clear_url_caches()


def create_tables(*models):
    """Создаёт таблицы для моделей. В проекте это делают миграции (migrate)."""
    from django.db import connection

    with connection.schema_editor() as editor:
        for model in models:
            editor.create_model(model)


def client(urlpatterns=None, **defaults):
    """Тестовый клиент Django с нашими адресами: client(urlpatterns).get('/books/')."""
    from django.test import Client
    from django.urls import clear_url_caches

    import lab.urls

    if urlpatterns is not None:
        lab.urls.urlpatterns = list(urlpatterns)
        clear_url_caches()
    return Client(**defaults)


def sql(queryset):
    """Какой SQL Django отправит в базу для этого QuerySet."""
    return str(queryset.query)


class count_queries:
    """Сколько запросов к базе случилось внутри блока with.

    with count_queries() as q:
        list(Book.objects.all())
    print(q.count)
    """

    def __enter__(self):
        from django.db import connection
        from django.test.utils import CaptureQueriesContext

        self._ctx = CaptureQueriesContext(connection)
        self._ctx.__enter__()
        return self

    def __exit__(self, *exc):
        self._ctx.__exit__(*exc)
        return False

    @property
    def count(self):
        return len(self._ctx.captured_queries)

    @property
    def queries(self):
        return [q["sql"] for q in self._ctx.captured_queries]
