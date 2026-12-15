---
id: admin
number: 12
title: Админка
summary: Django admin — готовая внутренняя панель для данных. Регистрация моделей, списки, фильтры, поиск, формы, inlines, действия и права.
part: course
---

Админка Django — одна из причин, по которым Django выбирают. Пара строк
кода — и у команды есть рабочая панель: списки, поиск, фильтры, формы
редактирования, история изменений и права доступа.

В этой главе админку можно открывать по-настоящему: тренажёр отправляет
HTTP-запросы в Django и получает те же HTML-страницы, что увидел бы браузер.
В тренажёре модели живут в приложении `lab`, поэтому адреса — вида
`/admin/lab/book/`; в настоящем проекте было бы `/admin/library/book/`.

План главы. Сначала разберёмся, кто и как попадает в админку и что она умеет «из коробки». Потом настроим главный экран — список: колонки, фильтры, поиск, вычисляемые колонки. Дальше — форма объекта и вложенные таблицы, массовые действия и, наконец, права: кто что может делать. В каждом уроке заглянем внутрь: какие запросы к базе делает страница и что браузер отправляет на сервер, когда вы нажимаете кнопку.

Админка часто становится первым интерфейсом проекта. Сайта для читателей ещё нет, а библиотекари уже заполняют каталог через админку, и к запуску в базе лежат настоящие данные. Поэтому настраивать её стоит всерьёз: это рабочее место людей на месяцы вперёд.

Чтобы проверять страницы, мы будем искать в HTML нужные кусочки функцией `re.findall(шаблон, текст)` из модуля `re` (регулярные выражения). Она возвращает список всех найденных совпадений. В шаблонах этой главы почти всегда одна конструкция: `(.*?)` — «любой текст, как можно короче»; то, что стоит в скобках, и попадает в результат. Например, `re.findall(r"<td>(.*?)</td>", html)` вернёт содержимое всех ячеек таблицы. Браузер показал бы то же самое, только красиво.

Всё в главе проверено на Django 6.1.4, а выводы команд вроде `createsuperuser` получены в настоящем учебном проекте.

# Что такое админка {#what-is-admin}

## Зачем это
Библиотекарям нужно каждый день работать с данными: добавить новые книги, исправить опечатку в имени автора, посмотреть, кто взял «Солярис». Вариантов три. Дать им консоль базы и SQL — опасно: одна команда `DELETE` без `WHERE`, и каталога нет. Написать свой интерфейс — недели работы: списки, поиск, формы, проверки, права. Или открыть админку Django — она готова через несколько минут после создания моделей.

В этом уроке разберём, откуда админка знает, как показывать ваши данные, кто может в неё войти и что происходит, когда в неё пытается войти посторонний.

## Пример руками: что админка берёт из модели
Админка не хранит своих настроек экранов. Почти всё, что она показывает, она выводит из модели, которую вы уже написали:

| Что видит библиотекарь | Откуда админка это берёт |
|---|---|
| название раздела «Книги» | `verbose_name_plural` модели |
| подпись поля «Название» | `verbose_name` поля |
| текстовое поле не длиннее 200 символов | `CharField(max_length=200)` |
| галочка «доступна» | `BooleanField` |
| выпадающий список авторов | `ForeignKey(Author)` |
| звёздочка «обязательное поле» | у поля нет `blank=True` |
| «Солярис» в списке и в заголовке формы | `__str__` модели |
| сообщение «Обязательное поле.» | проверка `full_clean()` |

Отсюда главное свойство админки: хорошо описанная модель сразу даёт хороший экран. Плохо описанная — экран с `Book object (17)` и полями `title`, `is_available`. Настройки админки, о которых вся глава, только уточняют то, что модель уже сказала.

## Как это устроено
Админка — приложение `django.contrib.admin`. Оно уже есть в
`INSTALLED_APPS` нового проекта, а в корневом `urls.py` подключено
по адресу `admin/`:

```python static
# config/urls.py
from django.contrib import admin
from django.urls import path

urlpatterns = [
    path("admin/", admin.site.urls),
]
```

Войти в админку может только пользователь с флагом `is_staff`.
Первого такого пользователя создают командой `createsuperuser`. Вот как она выглядит в настоящем проекте. Сначала мы попробовали пароль `12345`:

```text
$ python manage.py createsuperuser
Username (leave blank to use 'root'): admin
Email address: admin@example.com
Password:
Password (again):
This password is too short. It must contain at least 8 characters.
This password is too common.
This password is entirely numeric.
Bypass password validation and create user anyway? [y/N]: N
Password:
Password (again):
Superuser created successfully.
```

Пароль при вводе не показывается — это нормально. Три замечания пришли от проверок паролей из настройки `AUTH_PASSWORD_VALIDATORS`: короткий, из списка частых паролей, из одних цифр. Команда разрешает обойти проверку, но для пользователя, который может всё, так делать не стоит. Вместо `root` в первой строке у вас будет имя вашего пользователя в системе.

Суперпользователь (`is_superuser`) может всё; остальным сотрудникам права
выдают по моделям (об этом — в последнем уроке). Админка — для своих: это
внутренний инструмент, а не интерфейс для пользователей сайта.

В тренажёре всё то же самое делается из кода: создаём пользователя,
логиним тестовый клиент и открываем страницы.

```python django
from django.contrib import admin
from django.contrib.auth.models import User
from django.db import models
from django.urls import path
from django_lab import client, create_tables


class Book(models.Model):
    title = models.CharField(max_length=200)

    def __str__(self):
        return self.title


admin.site.register(Book)
create_tables(Book)
Book.objects.create(title="Солярис")
Book.objects.create(title="Дюна")

User.objects.create_superuser("admin", "admin@example.com", "admin-pass")
c = client([path("admin/", admin.site.urls)])
print(c.login(username="admin", password="admin-pass"))   # как форма входа

response = c.get("/admin/lab/book/")
html = response.content.decode()
print(response.status_code, "Солярис" in html, "Дюна" in html)
```

`c.login(...)` проверяет имя и пароль, как форма входа. `c.force_login(user)`
логинит без пароля — удобно в тестах.

## Кто попадёт внутрь
Мы постучались в админку четырьмя разными людьми. Вот что ответил Django:

| Кто | Что происходит |
|---|---|
| гость без входа | `302`: перенаправление на `/admin/login/?next=/admin/lab/book/` |
| пользователь без `is_staff`, верный пароль | форма входа снова, с ошибкой «Пожалуйста, введите корректные имя пользователя и пароль учётной записи. Оба поля могут быть чувствительны к регистру.» |
| сотрудник (`is_staff`) без прав | главная админки с текстом «У вас недостаточно полномочий для просмотра или изменения чего либо.», а список книг — `403` |
| суперпользователь | всё доступно |

Обратите внимание на вторую строку. Пароль верный, но Django отвечает так же, как на неверный. Это сделано намеренно: посторонний не должен узнать, что такой пользователь существует и пароль подошёл. Параметр `next` в первой строке — куда вернуть человека после входа.

## Адреса и история
У каждой зарегистрированной модели в админке одинаковый набор страниц:

| Адрес | Страница | Имя для `reverse` |
|---|---|---|
| `/admin/lab/book/` | список | `admin:lab_book_changelist` |
| `/admin/lab/book/add/` | новая книга | `admin:lab_book_add` |
| `/admin/lab/book/1/change/` | форма книги | `admin:lab_book_change` |
| `/admin/lab/book/1/delete/` | удаление с подтверждением | `admin:lab_book_delete` |
| `/admin/lab/book/1/history/` | история изменений | `admin:lab_book_history` |

Имена пригодятся, чтобы поставить ссылку на админку со страницы сайта: `reverse("admin:lab_book_change", args=[1])` вернёт `/admin/lab/book/1/change/`.

История ведётся сама. Каждое изменение через админку записывается в таблицу `django_admin_log`: кто, когда, какой объект и что поменял. Мы поменяли в тренажёре название книги и сняли галочку «доступна», и на странице истории появилась строка «Изменено Название и Доступна.». Изменения из кода (`save()`, `update()`) в эту историю не попадают: она знает только о том, что сделано через админку.

```vs
python: |
  # static
  # library/admin.py
  from django.contrib import admin
  from .models import Book

  admin.site.register(Book)
js: |
  // В Node готовой админки нет — её подключают отдельно, например AdminJS
  const admin = new AdminJS({
    resources: [{ resource: { model: getModelByName("Book"), client: prisma } }],
  });
  app.use(admin.options.rootPath, AdminJSExpress.buildRouter(admin));
note: |
  В мире Node админку собирают из отдельных библиотек или пишут сами.
  В Django она часть фреймворка: она уже знает поля, типы и связи моделей,
  поэтому одной строки register достаточно для рабочего списка и формы.
```

:::trap Админка не для пользователей
Не открывайте админку пользователям сайта и не стройте на ней функции
для них. Она рассчитана на доверенных сотрудников: права грубее, чем
нужно публичному интерфейсу, а внешний вид почти не настраивается.
:::

## Вход в админку — дверь, которую ищут
Адрес `/admin/` знают все, кто знает Django, и роботы постоянно пробуют на нём популярные пароли. Сам Django попытки входа не ограничивает. Обычные меры защиты:

- длинные пароли у всех сотрудников — проверки паролей из `AUTH_PASSWORD_VALIDATORS` уже включены в новом проекте;
- не раздавать `is_superuser` всем подряд: каждому — права по его работе;
- закрыть админку снаружи: пускать на `/admin/` только из офисной сети или VPN (это делают в nginx перед Django);
- вторым фактором входа и ограничением попыток занимаются отдельные пакеты, их подключают в серьёзных проектах.

## Частые ошибки
- **Забыли подключить `admin.site.urls`.** Модели зарегистрированы, а `/admin/` отвечает 404. Проверьте корневой `urls.py`.
- **Сотрудник без `is_staff`.** Права на модели выданы, а войти он не может: без флага `is_staff` админка его не пускает.
- **Один общий логин на всех.** История изменений превращается в «admin изменил всё», а уволившийся сотрудник сохраняет доступ.
- **Правки данных в обход админки, без следа.** Если важно знать, кто что менял, меняйте данные через админку или ведите свой журнал.

:::think Почему админка отвечает одинаково на «нет такого пользователя», «неверный пароль» и «не сотрудник»?
Любое различие в ответах — подсказка для взломщика. Если бы для существующего имени ответ отличался, перебором можно было бы сначала составить список настоящих логинов, а потом подбирать пароли только к ним. Одинаковый ответ на все неудачи не даёт такой подсказки. Сотруднику неудобно (он не понимает, что не так), но безопасность важнее: настоящий сотрудник спросит у коллег, а посторонний не узнает ничего.
:::

```exercise
id: predict-admin-access
type: predict
django: true
prompt: Кто попадёт в админку? Что напечатает код?
code: |
  from django.contrib import admin
  from django.contrib.auth.models import User
  from django.db import models
  from django.urls import path
  from django_lab import client, create_tables


  class Book(models.Model):
      title = models.CharField(max_length=200)


  admin.site.register(Book)
  create_tables(Book)
  c = client([path("admin/", admin.site.urls)])

  response = c.get("/admin/lab/book/")
  print(response.status_code, response["Location"])

  reader = User.objects.create_user("reader", password="reader-pass")
  c.force_login(reader)
  print(c.get("/admin/lab/book/").status_code)

  boss = User.objects.create_superuser("boss", "boss@example.com", "boss-pass")
  c.force_login(boss)
  print(c.get("/admin/lab/book/").status_code)
answer: |
  302 /admin/login/?next=/admin/lab/book/
  302
  200
explain: |
  Аноним получает перенаправление (302) на форму входа, а `next` запоминает,
  куда он шёл. Обычный пользователь без `is_staff` тоже отправляется на вход:
  в админку его не пустят. Суперпользователь видит список (200).
```

```exercise
id: quiz-staff
type: quiz
prompt: Какой флаг пользователя нужен, чтобы вообще войти в админку?
options:
  - "`is_staff`"
  - "`is_superuser`"
  - "`is_active` — его достаточно"
  - "Никакой: админка открыта всем, кто знает адрес"
answer: 0
explain: |
  В админку пускает `is_staff`. `is_superuser` даёт ещё и все права на все
  модели, но сотруднику достаточно `is_staff` и нужных прав. `is_active`
  нужен для входа куда угодно, но в админку одного его мало.
```

```exercise
id: order-first-login
type: order
prompt: Расставьте по порядку шаги, чтобы впервые войти в админку нового проекта.
items:
  - "Убедиться, что в urls.py есть path(\"admin/\", admin.site.urls)"
  - python manage.py migrate
  - python manage.py createsuperuser
  - python manage.py runserver
  - Открыть http://127.0.0.1:8000/admin/ и войти
explain: |
  Таблицы пользователей и сессий создаёт `migrate`, поэтому
  `createsuperuser` идёт после него. Затем запускаем сервер и входим.
```

```exercise
id: quiz-not-staff-login
type: quiz
prompt: |
  У пользователя нет флага `is_staff`. Он открывает `/admin/login/` и вводит
  своё имя и **верный** пароль. Что он увидит?
options:
  - "Форму входа с ошибкой, как при неверном пароле"
  - "Главную страницу админки без разделов"
  - "Ответ 403 «Доступ запрещён»"
  - "Сообщение «Вы не сотрудник»"
answer: 0
explain: |
  Для админки такой вход неудачный, и Django отвечает так же, как на неверный
  пароль: «Пожалуйста, введите корректные имя пользователя и пароль учётной
  записи». Так посторонний не узнает, что пользователь существует и пароль
  подошёл. Главную страницу без разделов увидит сотрудник с `is_staff`, но без прав.
```

## Итог
- Админка — приложение `django.contrib.admin` по адресу `admin/`; экраны она строит из моделей.
- Войти может пользователь с `is_staff`; первого создаёт `createsuperuser`, пароль проверяют валидаторы.
- Неудачный вход любого рода выглядит одинаково — так задумано.
- Каждое изменение через админку попадает в историю `django_admin_log`.
- Это внутренний инструмент для сотрудников, а не интерфейс сайта; вход в него защищают отдельно.

# Регистрация моделей и русские названия {#register}

## Зачем это
Админка показывает только те модели, о которых ей сказали. Это сделано намеренно: в проекте бывают служебные таблицы, которые сотрудникам видеть незачем. Поэтому первый шаг — зарегистрировать модель.

Второй шаг — назвать всё по-человечески. Библиотекарь должен видеть «Книги», «Название», «Год издания», а не `Books`, `title` и `year`. В этом уроке разберём, где живут эти названия, почему они пишутся в модели, а не в админке, и какие ловушки прячутся в автоматических подписях Django.

## Пример руками: откуда берутся подписи
Возьмём модель без единой настройки и посмотрим, как Django её подпишет:

| Где видно | Что напишет Django | Как он это получил |
|---|---|---|
| раздел на главной | «Books» | имя класса `Book` + «s» |
| заголовок колонки | «Title» | имя поля `title` с большой буквы |
| строка в списке | «Book object (1)» | нет `__str__` |
| раздел приложения | «Lab» | имя приложения |

Подписи по-английски — полбеды. Хуже, что правило «прибавить s» срабатывает и для русских слов. Если задать только `verbose_name = "книга"`, во множественном числе Django напишет «книгаs». Мы проверили: `Book._meta.verbose_name_plural` для такой модели равен `'книгаs'`. Поэтому для русских названий всегда задают обе формы.

## Как это устроено
Регистрация живёт в `admin.py` приложения. Короткий вариант —
`admin.site.register(Author)`. Если нужна настройка — класс `ModelAdmin`
с декоратором `@admin.register`:

```python static
# library/admin.py
from django.contrib import admin
from .models import Author, Book

admin.site.register(Author)


@admin.register(Book)
class BookAdmin(admin.ModelAdmin):
    list_display = ["title", "author", "year"]
```

Как Django находит этот файл? При запуске приложение админки проходит по всем приложениям из `INSTALLED_APPS` и импортирует у каждого модуль `admin`. Регистрация срабатывает в момент импорта. Поэтому файл должен называться именно `admin.py` и лежать в папке приложения: регистрация в другом файле, который никто не импортирует, просто не выполнится.

Русские названия задаются в модели: у поля — первым аргументом (или
`verbose_name=`), у модели — в `Meta`. Объект в админке подписывается
своим `__str__`.

```python django
from django.contrib import admin
from django.contrib.auth.models import User
from django.db import models
from django.urls import path
from django_lab import client, create_tables


class Author(models.Model):
    name = models.CharField("имя", max_length=200)

    class Meta:
        verbose_name = "автор"
        verbose_name_plural = "авторы"

    def __str__(self):
        return self.name


class Book(models.Model):
    title = models.CharField("название", max_length=200)
    author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books", verbose_name="автор")
    year = models.PositiveIntegerField("год издания", null=True, blank=True)

    class Meta:
        verbose_name = "книга"
        verbose_name_plural = "книги"

    def __str__(self):
        return self.title


admin.site.register(Author)


@admin.register(Book)
class BookAdmin(admin.ModelAdmin):
    list_display = ["title", "author", "year"]


create_tables(Author, Book)
Book.objects.create(title="Солярис", author=Author.objects.create(name="Станислав Лем"), year=1961)

c = client([path("admin/", admin.site.urls)])
c.force_login(User.objects.create_superuser("admin", "admin@example.com", "admin-pass"))
index = c.get("/admin/").content.decode()
print("Книги" in index, "Авторы" in index)
books = c.get("/admin/lab/book/").content.decode()
print("Название" in books, "Год издания" in books, "Станислав Лем" in books)
```

Подписи пишут с маленькой буквы: «название», «книга». Большую букву в заголовках Django поставит сам, а в середине фразы («Удалить выбранные книги») слово останется маленьким. Мы проверили: в списке действий появилось именно «Удалить выбранные книги».

Название раздела на главной странице админки — это приложение. В тренажёре
он называется «Lab»; в проекте его задают в `apps.py`:
`verbose_name = "Библиотека"`.

## Каким должен быть __str__
`__str__` в админке виден везде: в списке, в заголовке формы, в выпадающих списках других моделей, в истории изменений, в сообщениях после сохранения. Мы сохранили книгу в тренажёре и получили сообщение «Книга “Солярис“ был успешно изменен.» — именно так, с несогласованным родом: в русском переводе Django одна фраза на все модели. Хороший `__str__` отвечает на два требования.

**Различает объекты.** В библиотеке две «Дюны» в разных переводах. Если `__str__` возвращает только название, в выпадающем списке будут две одинаковые строки, и библиотекарь выберет наугад. Добавьте то, что их различает: `f"{self.title} ({self.year})"`.

**Ничего не спрашивает у базы.** Соблазнительно написать `f"{self.title} — {self.author.name}"`. Но `self.author` — это запрос к таблице авторов, и в списке он выполнится для каждой строки. Мы проверили в тренажёре: список из 20 книг с таким `__str__` сделал 25 запросов вместо 5 — та самая проблема N+1 из прошлой главы. Если без автора никак, добавьте в `ModelAdmin` строку `list_select_related = ["author"]`: с ней в тренажёре снова стало 5 запросов.

## ModelAdmin — набор ручек
Класс настроек можно подключить и без декоратора: `admin.site.register(Book, BookAdmin)`. Это та же регистрация, только записанная одной строкой после класса. Декоратор удобнее тем, что модель видна прямо над классом. Выберите один стиль и держитесь его во всём проекте.

`admin.site.register(Book)` без класса настроек использует `ModelAdmin` по умолчанию: одна колонка с `__str__`, все поля в форме, без поиска и фильтров. Свой класс `BookAdmin(admin.ModelAdmin)` — это тот же набор, где вы поворачиваете нужные ручки: `list_display`, `search_fields`, `readonly_fields` и десятки других. Каждая ручка — атрибут класса или метод, который можно переопределить. Всё, что будет дальше в главе, — это ручки одного и того же класса.

Разделы на главной странице админки идут по алфавиту названий приложений, а модели внутри раздела — по алфавиту своих `verbose_name_plural`. Поэтому русские названия влияют и на порядок: «Авторы» встанут выше «Книг».

## Заголовок самой админки
Вверху каждой страницы написано «Администрирование Django», а во вкладке браузера — «Административный сайт Django». Для своей команды это меняют одной строкой в `admin.py` любого приложения или в `urls.py`:

```python static
admin.site.site_header = "Библиотека"           # заголовок вверху страниц
admin.site.site_title = "Библиотека"            # конец названия вкладки браузера
admin.site.index_title = "Каталог и читатели"   # заголовок главной админки
```

Мы проверили: после замены `site_title` вкладка главной страницы называется «Администрирование сайта | Библиотека». Мелочь, но сотрудники с несколькими открытыми системами перестают путать вкладки.

```vs
python: |
  # static
  class Book(models.Model):
      title = models.CharField("название", max_length=200)

      class Meta:
          verbose_name = "книга"
          verbose_name_plural = "книги"
js: |
  // AdminJS: подписи задают в настройках ресурса, отдельно от схемы
  {
    resource: Book,
    options: {
      properties: { title: { label: "Название" } },
    },
  }
note: |
  В Django подписи живут прямо в модели, рядом с полями. Их используют все
  «батарейки» сразу: админка, формы, сообщения об ошибках проверки.
```

:::trap Одна модель — одна регистрация
`admin.site.register(Book)` и потом `@admin.register(Book)` для той же
модели дадут `AlreadyRegistered`. Если нужна настройка — оставьте только
класс с декоратором.
:::

## Частые ошибки
- **Только `verbose_name` без множественного числа.** Получится «книгаs» в разделе и в сообщениях.
- **Регистрация не в `admin.py`.** Файл с регистрацией никто не импортирует — модели в админке нет, а ошибки тоже нет.
- **Подписи с большой буквы.** «Удалить выбранные Книги» — Django вставляет подпись в середину фраз как есть.
- **Нет `__str__`.** В выпадающем списке авторов на форме книги будут «Author object (1)», «Author object (2)» — выбрать нужного невозможно.

:::think Почему подписи пишут в модели, а не в настройках админки?
Модель — единственное место, которое знает про данные всё, а подписи нужны не только админке. Формы на сайте возьмут «название» оттуда же, сообщения проверки напишут «Убедитесь, что название…», API-документация покажет описание поля. Если подписи жили бы в админке, их пришлось бы повторять в каждом таком месте, и рано или поздно они бы разошлись.
:::

```exercise
id: fill-register
type: fill
title: Регистрация в админке
django: true
prompt: |
  Заполните пропуски: зарегистрируйте `Author` коротким способом, а `Book` —
  через декоратор и класс настроек `BookAdmin`.
starter: |
  from django.contrib import admin
  from django.db import models
  from django_lab import create_tables


  class Author(models.Model):
      name = models.CharField(max_length=200)


  class Book(models.Model):
      title = models.CharField(max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")


  admin.site.___(Author)


  @admin.___(Book)
  class BookAdmin(admin.___):
      list_display = ["title", "author"]


  create_tables(Author, Book)
solution: |
  from django.contrib import admin
  from django.db import models
  from django_lab import create_tables


  class Author(models.Model):
      name = models.CharField(max_length=200)


  class Book(models.Model):
      title = models.CharField(max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")


  admin.site.register(Author)


  @admin.register(Book)
  class BookAdmin(admin.ModelAdmin):
      list_display = ["title", "author"]


  create_tables(Author, Book)
check: |
  from django.contrib.auth.models import User
  from django.urls import path
  from django_lab import client
  assert admin.site.is_registered(Author), "Author не зарегистрирован в админке."
  assert admin.site.is_registered(Book), "Book не зарегистрирован в админке."
  assert isinstance(admin.site._registry[Book], BookAdmin), "Book должен быть зарегистрирован с настройками BookAdmin."
  Book.objects.create(title="Солярис", author=Author.objects.create(name="Станислав Лем"))
  c = client([path("admin/", admin.site.urls)])
  c.force_login(User.objects.create_superuser("admin", "admin@example.com", "admin-pass"))
  for url in ["/admin/lab/author/", "/admin/lab/book/"]:
      status = c.get(url).status_code
      assert status == 200, f"GET {url}: ожидали 200, получили {status}"
  html = c.get("/admin/lab/book/").content.decode()
  assert "column-author" in html, "В списке книг должна быть колонка author из list_display."
hints:
  - "Короткий способ — метод сайта админки, который «регистрирует» модель."
  - "Декоратор называется так же, как метод: `@admin.register(...)`. Класс настроек наследуют от `ModelAdmin`."
  - "`admin.site.register(Author)`, `@admin.register(Book)`, `class BookAdmin(admin.ModelAdmin):`."
explain: |
  `admin.site.register(Model)` подключает модель с настройками по умолчанию.
  `@admin.register(Model)` делает то же самое, но с классом `ModelAdmin`, в
  котором описывают, как модель выглядит в админке.
```

```exercise
id: verbose-names
type: code
title: Админка по-русски
django: true
prompt: |
  Дайте моделям человеческие имена:

  - `Author` — «автор» / «авторы», поле `name` — «имя»;
  - `Book` — «книга» / «книги», поле `title` — «название», поле `year` — «год издания».

  Модели уже зарегистрированы в админке.
starter: |
  from django.contrib import admin
  from django.db import models
  from django_lab import create_tables


  class Author(models.Model):
      name = models.CharField(max_length=200)

      def __str__(self):
          return self.name


  class Book(models.Model):
      title = models.CharField(max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
      year = models.PositiveIntegerField(null=True, blank=True)

      def __str__(self):
          return self.title


  admin.site.register(Author)


  @admin.register(Book)
  class BookAdmin(admin.ModelAdmin):
      list_display = ["title", "author", "year"]


  create_tables(Author, Book)
solution: |
  from django.contrib import admin
  from django.db import models
  from django_lab import create_tables


  class Author(models.Model):
      name = models.CharField("имя", max_length=200)

      class Meta:
          verbose_name = "автор"
          verbose_name_plural = "авторы"

      def __str__(self):
          return self.name


  class Book(models.Model):
      title = models.CharField("название", max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
      year = models.PositiveIntegerField("год издания", null=True, blank=True)

      class Meta:
          verbose_name = "книга"
          verbose_name_plural = "книги"

      def __str__(self):
          return self.title


  admin.site.register(Author)


  @admin.register(Book)
  class BookAdmin(admin.ModelAdmin):
      list_display = ["title", "author", "year"]


  create_tables(Author, Book)
check: |
  from django.contrib.auth.models import User
  from django.urls import path
  from django_lab import client
  for model, single, plural in [(Author, "автор", "авторы"), (Book, "книга", "книги")]:
      got = (str(model._meta.verbose_name), str(model._meta.verbose_name_plural))
      assert got == (single, plural), f"{model.__name__}: ожидали verbose_name «{single}» и verbose_name_plural «{plural}», получили {got}"
  for model, field, label in [(Author, "name", "имя"), (Book, "title", "название"), (Book, "year", "год издания")]:
      got = str(model._meta.get_field(field).verbose_name)
      assert got == label, f"{model.__name__}.{field}: ожидали подпись «{label}», получили «{got}»"
  Book.objects.create(title="Солярис", author=Author.objects.create(name="Станислав Лем"), year=1961)
  c = client([path("admin/", admin.site.urls)])
  c.force_login(User.objects.create_superuser("admin", "admin@example.com", "admin-pass"))
  index = c.get("/admin/").content.decode()
  assert "Книги" in index and "Авторы" in index, "На главной странице админки должны быть разделы «Книги» и «Авторы»."
  html = c.get("/admin/lab/book/").content.decode()
  assert "Название" in html and "Год издания" in html, "В списке книг заголовки колонок должны быть «Название» и «Год издания»."
hints:
  - "Подпись поля — первый аргумент: `models.CharField(\"имя\", max_length=200)`."
  - "Имя модели — во вложенном `class Meta:` с `verbose_name` и `verbose_name_plural`."
  - "`class Meta:` / `verbose_name = \"книга\"` / `verbose_name_plural = \"книги\"` — внутри `Book`, и так же для `Author`."
explain: |
  Админка берёт подписи из модели: `verbose_name` поля становится
  заголовком колонки и подписью в форме, а `verbose_name_plural` модели —
  названием раздела. Первую букву админка делает заглавной сама.
```

```exercise
id: predict-verbose-plural
type: predict
django: true
prompt: Что напечатает код?
code: |
  from django.db import models


  class Book(models.Model):
      title = models.CharField("название", max_length=200)

      class Meta:
          verbose_name = "книга"


  print(Book._meta.verbose_name)
  print(Book._meta.verbose_name_plural)
  print(Book._meta.get_field("title").verbose_name)
answer: |
  книга
  книгаs
  название
explain: |
  Если `verbose_name_plural` не задан, Django делает его сам по английскому
  правилу: прибавляет «s» к `verbose_name`. Для русских слов это даёт
  «книгаs», поэтому множественное число задают явно. Подпись поля — первый
  аргумент `CharField`.
```

## Итог
- `admin.site.register(Model)` — быстро; `@admin.register(Model)` + `ModelAdmin` — с настройками; всё это в `admin.py` приложения.
- Подписи — в модели: у поля первым аргументом, у модели в `Meta` обе формы — `verbose_name` и `verbose_name_plural`.
- Подписи пишут с маленькой буквы; объект в админке подписан своим `__str__`.
- Заголовки админки — `site_header`, `site_title`, `index_title`; раздел приложения — `verbose_name` в `apps.py`.
- Одну модель регистрируют один раз.

# Список: list_display, list_filter, search_fields {#changelist}

## Зачем это
Список объектов — главный экран админки. Библиотекарь открывает его десятки раз в день с конкретными вопросами: какие книги сейчас выданы, есть ли у нас Лем, что поступило в этом году. По умолчанию список показывает одну колонку с `__str__` и больше ничего — на такие вопросы он не отвечает.

Три настройки превращают его в рабочий инструмент: колонки, фильтры сбоку и строка поиска. В этом уроке настроим их, посмотрим, как фильтры и поиск записываются в адресе страницы, и заглянем в базу: какие запросы делает одна страница списка.

## Пример руками: вопрос → настройка → адрес
| Вопрос библиотекаря | Настройка | Что появляется в адресе |
|---|---|---|
| какие книги выданы | `list_filter = ["is_available"]` | `?is_available__exact=0` |
| есть ли у нас Лем | `search_fields = ["title", "author__name"]` | `?q=Лем` |
| что новее всего | клик по колонке «год» | `?o=-3` (третья колонка, по убыванию) |
| выданные книги Лема | фильтр и поиск вместе | `?is_available__exact=0&q=Лем` |

Фильтры, поиск и сортировка — просто параметры адреса. Значит, нужный список можно сохранить в закладки браузера или отправить коллеге ссылкой: «вот выданные книги Лема».

## Как это устроено
```python static
@admin.register(Book)
class BookAdmin(admin.ModelAdmin):
    list_display = ["title", "author", "year", "is_available"]   # колонки
    list_filter = ["is_available", "author"]                    # фильтры справа
    search_fields = ["title", "author__name"]                   # строка поиска
    ordering = ["title"]                                        # сортировка
    list_per_page = 50                                          # строк на странице
```

- `list_display` — колонки. Для `ForeignKey` показывается `__str__`
  связанного объекта, для `BooleanField` — значок. Первая колонка — ссылка
  на форму объекта.
- `list_filter` — фильтры. Для булевых полей, дат, choices и связей Django
  сам строит варианты.
- `search_fields` — где искать текст из строки поиска. По умолчанию это
  `icontains`; через `__` можно искать по связанной модели. Префикс `=` —
  точное совпадение, `^` — «начинается с».
- `ordering` — сортировка списка (кликом по заголовку её можно поменять).

```python django
import re
from django.contrib import admin
from django.contrib.auth.models import User
from django.db import models
from django.urls import path
from django_lab import client, create_tables


class Author(models.Model):
    name = models.CharField(max_length=200)

    def __str__(self):
        return self.name


class Book(models.Model):
    title = models.CharField(max_length=200)
    author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
    year = models.PositiveIntegerField(null=True, blank=True)
    is_available = models.BooleanField(default=True)

    def __str__(self):
        return self.title


@admin.register(Book)
class BookAdmin(admin.ModelAdmin):
    list_display = ["title", "author", "year", "is_available"]
    list_filter = ["is_available"]
    search_fields = ["title", "author__name"]
    ordering = ["title"]


create_tables(Author, Book)
lem = Author.objects.create(name="Станислав Лем")
herbert = Author.objects.create(name="Фрэнк Герберт")
Book.objects.create(title="Солярис", author=lem, year=1961)
Book.objects.create(title="Эдем", author=lem, year=1959, is_available=False)
Book.objects.create(title="Дюна", author=herbert, year=1965)

c = client([path("admin/", admin.site.urls)])
c.force_login(User.objects.create_superuser("admin", "admin@example.com", "admin-pass"))


def titles(params=None):
    html = c.get("/admin/lab/book/", params or {}).content.decode()
    return re.findall(r'<th class="field-title"><a [^>]*>(.*?)</a>', html)


print(titles())
print(titles({"q": "Лем"}))
print(titles({"is_available__exact": "0"}))
```

Функция `titles` вытаскивает названия из HTML-таблицы: у ячеек админка
ставит классы `field-<поле>`, а у заголовков — `column-<поле>`.

## Фильтры по датам и свои фильтры
Для поля даты фильтр строится сам. Мы добавили в `list_filter` поле `added` (дата поступления) и получили варианты «Сегодня», «Последние 7 дней», «Этот месяц», «Этот год». Для полей с `choices` фильтр показывает подписи вариантов, для `ForeignKey` — список связанных объектов.

Когда готового варианта нет, пишут свой фильтр. Например, библиотекарь хочет делить книги на классику до 1970 года и новые:

```python static
class EraFilter(admin.SimpleListFilter):
    title = "эпоха"                 # заголовок фильтра
    parameter_name = "era"          # имя параметра в адресе: ?era=classic

    def lookups(self, request, model_admin):
        return [("classic", "до 1970"), ("modern", "1970 и позже")]

    def queryset(self, request, queryset):
        if self.value() == "classic":
            return queryset.filter(year__lt=1970)
        if self.value() == "modern":
            return queryset.filter(year__gte=1970)
        return queryset             # вариант «Все» — без фильтра


@admin.register(Book)
class BookAdmin(admin.ModelAdmin):
    list_filter = [EraFilter, "added"]
```

`lookups` возвращает пары «значение в адресе — подпись», а `queryset` получает выбранное значение и сужает выборку обычным `filter()`. Мы проверили на 20 книгах 1950–2007 годов: `?era=modern` оставил 13 книг. Фильтр — тот же QuerySet из прошлой главы, только вариант выбирает человек мышкой.

## Навигация по датам: date_hierarchy
Для списков, которые растут каждый день (выдачи, поступления), удобна ещё одна настройка: `date_hierarchy = "added"`. Над таблицей появляется строка с годами. Клик по году показывает месяцы, клик по месяцу — дни. Мы проверили на трёх книгах, поступивших в марте и июле 2025-го и в январе 2026-го: сначала админка предложила годы 2025 и 2026, а внутри 2025-го — «Март 2025 г.» и «Июль 2025 г.». Пустые месяцы она не показывает: варианты берутся из настоящих данных одним запросом к базе.

## Поиск из нескольких слов
Что найдёт поиск «Станислав Солярис»? Админка делит строку на слова, и **каждое** слово должно найтись хотя бы в одном из полей `search_fields`. Вот условие, которое ушло в базу (мы взяли его из журнала запросов):

```text
WHERE (("lab_book"."title" LIKE '%Станислав%' OR "lab_author"."name" LIKE '%Станислав%')
   AND ("lab_book"."title" LIKE '%Солярис%' OR "lab_author"."name" LIKE '%Солярис%'))
```

«Станислав» нашёлся в имени автора, «Солярис» — в названии, и в ответе ровно одна книга. А поиск «Лем Эдем» в тренажёре вернул только «Эдем»: «Лем» есть у обеих книг Лема, но «Эдем» — только у одной. Получается удобный поиск «как в интернете»: чем больше слов, тем точнее результат.

## Что происходит в базе
Мы посчитали запросы при открытии списка из 33 книг. Их пять:

1. прочитать сессию — кто пришёл;
2. прочитать пользователя;
3. `COUNT(*)` книг с учётом фильтров и поиска — сколько показать страниц;
4. `COUNT(*)` всех книг — для надписи «1 результат (3 всего)»;
5. сами книги — сразу с авторами через `JOIN`.

Пятый запрос интересный. Колонка `author` есть в `list_display`, и админка сама добавила `select_related` для неё: никакого N+1 на авторах. Это делает настройка `list_select_related`, которая по умолчанию смотрит на `ForeignKey` в колонках.

Четвёртый запрос на больших таблицах дорогой: в PostgreSQL `COUNT(*)` по миллионам строк занимает заметное время. Его отключают настройкой `show_full_result_count = False`. Мы проверили: запросов стало четыре, а надпись сменилась с «1 результат (3 всего)» на «1 результат (Показать все)».

Ещё две детали из того же журнала. В конец сортировки админка дописала `"lab_book"."id" DESC`: при одинаковых названиях порядок строк должен быть одним и тем же, иначе при переходе на следующую страницу книги могли бы повторяться или пропадать. А пустые значения (книга без года) админка показывает прочерком «-»: это настройка `empty_value_display`.

```vs
python: |
  # static
  class BookAdmin(admin.ModelAdmin):
      list_display = ["title", "author", "year"]
      list_filter = ["is_available"]
      search_fields = ["title", "author__name"]
js: |
  // Свой список в React: всё руками
  const [query, setQuery] = useState("");
  const { data } = useSWR(`/api/books/?q=${query}&available=1`);
  return <BookTable rows={data} columns={["title", "author", "year"]} />;
note: |
  В своём интерфейсе поиск, фильтры, пагинацию и сортировку нужно писать
  и на фронтенде, и в API. В админке это три строки настроек: Django сам
  построит запросы к базе и HTML.
```

:::trap Поиск и кириллица в SQLite
Поиск админки работает через `icontains`. В SQLite (и в тренажёре) он не
различает регистр только у латиницы, поэтому в примерах ищем «Лем», а не
«лем». В PostgreSQL регистр кириллицы тоже не важен.
:::

## Частые ошибки
- **`search_fields = ["author"]`.** Искать по связи целиком нельзя, только по её полю. Ошибка появится не при запуске, а при первом поиске: `FieldError: Unsupported lookup 'icontains' for ForeignKey or join on the field not permitted.` Правильно — `author__name`.
- **Поиск по длинному тексту на большой таблице.** `LIKE '%слово%'` не может использовать обычный индекс и перебирает все строки. Для описаний книг лучше точный поиск (`=isbn`), начало строки (`^title`) или полнотекстовый поиск PostgreSQL.
- **Фильтр по полю с тысячами значений.** `list_filter = ["author"]` при десяти тысячах авторов вырастит боковую панель на десять тысяч строк.
- **`ordering` по полю без индекса.** Каждая страница списка будет сортировать всю таблицу.

:::think Почему поиск админки ищет каждое слово отдельно, а не всю фразу целиком?
Люди вводят слова не в том порядке и не подряд: «Лем Солярис», хотя в данных «Солярис» в названии, а «Станислав Лем» в имени автора. Фраза целиком не нашлась бы ни в одном поле. Деление на слова с условием «каждое слово где-нибудь есть» лучше совпадает с тем, как люди ищут. Если нужна фраза целиком, её берут в кавычки. Мы проверили на книгах «Дети Дюны», «Дюна» и «Дети капитана Гранта»: запрос `Дюны Дети` без кавычек нашёл «Дети Дюны» (оба слова есть, порядок не важен), а `"Дюны Дети"` в кавычках не нашёл ничего: такой фразы нет ни в одном названии.
:::

```exercise
id: quiz-search-fields
type: quiz
prompt: |
  У `BookAdmin` указано `search_fields = ["title", "author__name"]`. Какие
  книги найдёт поиск «Лем»?
options:
  - "Книги, в названии которых есть «Лем», и книги авторов, в имени которых есть «Лем»"
  - "Только книги, название которых равно «Лем»"
  - Только книги автора с именем ровно «Лем»
  - Ничего — поиск по связанной модели не работает
answer: 0
explain: |
  Каждое поле из `search_fields` проверяется через `icontains`, и условия
  соединяются через ИЛИ. `author__name` ищет по имени связанного автора —
  так «Станислав Лем» найдётся по «Лем».
```

```exercise
id: changelist-config
type: code
title: Удобный список книг
django: true
prompt: |
  Настройте `BookAdmin`:

  - колонки: `title`, `author`, `year`, `is_available` (именно в таком порядке);
  - фильтры по `is_available` и по `author`;
  - поиск по названию и по имени автора;
  - сортировка по названию.
starter: |
  from django.contrib import admin
  from django.db import models
  from django_lab import create_tables


  class Author(models.Model):
      name = models.CharField(max_length=200)

      def __str__(self):
          return self.name


  class Book(models.Model):
      title = models.CharField(max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
      year = models.PositiveIntegerField(null=True, blank=True)
      is_available = models.BooleanField(default=True)

      def __str__(self):
          return self.title


  @admin.register(Book)
  class BookAdmin(admin.ModelAdmin):
      pass


  create_tables(Author, Book)
solution: |
  from django.contrib import admin
  from django.db import models
  from django_lab import create_tables


  class Author(models.Model):
      name = models.CharField(max_length=200)

      def __str__(self):
          return self.name


  class Book(models.Model):
      title = models.CharField(max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
      year = models.PositiveIntegerField(null=True, blank=True)
      is_available = models.BooleanField(default=True)

      def __str__(self):
          return self.title


  @admin.register(Book)
  class BookAdmin(admin.ModelAdmin):
      list_display = ["title", "author", "year", "is_available"]
      list_filter = ["is_available", "author"]
      search_fields = ["title", "author__name"]
      ordering = ["title"]


  create_tables(Author, Book)
check: |
  import re
  from django.contrib.auth.models import User
  from django.urls import path
  from django_lab import client
  lem = Author.objects.create(name="Станислав Лем")
  herbert = Author.objects.create(name="Фрэнк Герберт")
  Book.objects.create(title="Солярис", author=lem, year=1961)
  Book.objects.create(title="Эдем", author=lem, year=1959, is_available=False)
  Book.objects.create(title="Дюна", author=herbert, year=1965)
  Book.objects.create(title="Мессия Дюны", author=herbert, year=1969, is_available=False)
  c = client([path("admin/", admin.site.urls)])
  c.force_login(User.objects.create_superuser("admin", "admin@example.com", "admin-pass"))

  def page(params=None):
      response = c.get("/admin/lab/book/", params or {})
      assert response.status_code == 200, f"Список книг с параметрами {params}: ожидали 200, получили {response.status_code}"
      return response.content.decode()

  def titles(html):
      return re.findall(r'<th class="field-title"><a [^>]*>(.*?)</a>', html)

  html = page()
  columns = re.findall(r'<th scope="col" class="[^"]*column-(\w+)', html)
  assert columns == ["title", "author", "year", "is_available"], f"Колонки: ожидали title, author, year, is_available, получили {columns}"
  got = titles(html)
  assert got == ["Дюна", "Мессия Дюны", "Солярис", "Эдем"], f"Список должен быть отсортирован по названию, получили {got}"
  got = titles(page({"q": "Лем"}))
  assert got == ["Солярис", "Эдем"], f"Поиск «Лем» должен находить книги по имени автора, получили {got}"
  got = titles(page({"q": "Дюн"}))
  assert got == ["Дюна", "Мессия Дюны"], f"Поиск «Дюн» должен находить книги по названию, получили {got}"
  got = titles(page({"is_available__exact": "0"}))
  assert got == ["Мессия Дюны", "Эдем"], f"Фильтр по is_available: ожидали только выданные книги, получили {got}"
  got = titles(page({"author__id__exact": str(herbert.pk)}))
  assert got == ["Дюна", "Мессия Дюны"], f"Фильтр по автору: ожидали книги Герберта, получили {got}"
hints:
  - "Нужны четыре атрибута класса: `list_display`, `list_filter`, `search_fields`, `ordering` — все списки."
  - "Поиск по связанной модели пишется через двойное подчёркивание: `author__name`."
  - "`list_display = [\"title\", \"author\", \"year\", \"is_available\"]`, `list_filter = [\"is_available\", \"author\"]`, `search_fields = [\"title\", \"author__name\"]`, `ordering = [\"title\"]`."
explain: |
  Каждый атрибут `ModelAdmin` превращается в часть страницы: колонки,
  панель фильтров, строку поиска и порядок строк. Под капотом это обычный
  QuerySet с `filter`, `Q(...icontains...)` и `order_by`.
```

```exercise
id: quiz-url-params
type: quiz
prompt: |
  Коллега прислал ссылку `/admin/lab/book/?is_available__exact=0&q=Лем`.
  Что откроется?
options:
  - "Выданные книги, в названии или у автора которых есть «Лем»"
  - "Все книги Лема и все выданные книги"
  - "Доступные книги Лема"
  - "Форма новой книги с автором Лем"
answer: 0
explain: |
  `is_available__exact=0` — фильтр «доступна: нет», то есть выданные книги.
  `q=Лем` — поиск по `search_fields`. Фильтр и поиск действуют вместе, через И:
  в списке только книги, которые подходят под оба условия.
```

## Итог
- `list_display` — колонки, первая — ссылка на объект; `ForeignKey` в колонках подгружается через `JOIN` сам.
- `list_filter` — фильтры сбоку, `search_fields` — поиск (`icontains`, через связи — `author__name`); каждое слово поиска должно найтись хоть в одном поле.
- Фильтры, поиск и сортировка живут в параметрах адреса — ссылкой можно поделиться.
- Страница списка — около пяти запросов; на больших таблицах помогает `show_full_result_count = False`.
- В тренажёре таблицу удобно разбирать по классам `field-…` и `column-…`.

# Колонки-методы и list_editable {#columns}

## Зачем это
Не всё, что хочется видеть в списке, хранится в поле. «Сколько книг у автора», «классика ли это», «сколько дней книга на руках» — это вычисления из данных. А некоторые поля удобно менять прямо в списке: отметить десять книг доступными, не открывая десять форм.

Для первого в админке есть колонки-методы, для второго — `list_editable`. Оба инструмента простые, но у первого есть ловушка, которая незаметно делает список в двадцать раз медленнее. В этом уроке посчитаем её запросы и исправим тем же способом, что в главе про ORM.

## Пример руками: колонка, которая ходит в базу
Список авторов с колонкой «Книг». Самый короткий способ — метод, который считает книги у каждого автора: `obj.books.count()`. Посчитаем запросы для страницы из 20 авторов:

| Что делает страница | Запросов |
|---|---|
| сессия, пользователь, два `COUNT` для пагинации | 4 |
| сами авторы | 1 |
| `obj.books.count()` для каждого из 20 авторов | 20 |
| **всего** | **25** |

Мы проверили в тренажёре — ровно 25. На странице из ста авторов (столько админка показывает по умолчанию, `list_per_page = 100`) будет 105 запросов. Это N+1 из прошлой главы, только спрятанный в колонку. Лечится тем же: посчитать всё одним запросом через `annotate`, а метод пусть только достаёт готовое число.

## Как это устроено
В `list_display` можно указать имя **метода** `ModelAdmin`. Метод получает
объект и возвращает значение колонки. Декоратор `@admin.display` задаёт
заголовок, значок вместо `True`/`False` и сортировку:

```python static
@admin.register(Book)
class BookAdmin(admin.ModelAdmin):
    list_display = ["title", "author", "is_available", "is_classic"]
    list_editable = ["is_available"]

    @admin.display(description="Классика", boolean=True)
    def is_classic(self, obj):
        return obj.year is not None and obj.year < 1970
```

`list_editable` превращает колонку в поле ввода прямо в таблице, а внизу
появляется кнопка «Сохранить». Такую колонку нельзя сделать первой — первая
колонка остаётся ссылкой на объект (это меняет `list_display_links`).

Метод-колонка вызывается для **каждой** строки. Если внутри запрос к базе
(`obj.books.count()`), получится N+1 из прошлой главы. Лечится так же:
посчитать всё одним запросом в `get_queryset`.

```python django
import re
from django.contrib import admin
from django.contrib.auth.models import User
from django.db import models
from django.db.models import Count
from django.urls import path
from django_lab import client, count_queries, create_tables


class Author(models.Model):
    name = models.CharField(max_length=200)

    def __str__(self):
        return self.name


class Book(models.Model):
    title = models.CharField(max_length=200)
    author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")


@admin.register(Author)
class AuthorAdmin(admin.ModelAdmin):
    list_display = ["name", "books_count"]

    def get_queryset(self, request):
        return super().get_queryset(request).annotate(n_books=Count("books"))

    @admin.display(description="Книг", ordering="n_books")
    def books_count(self, obj):
        return obj.n_books


create_tables(Author, Book)
for name, count in [("Станислав Лем", 3), ("Фрэнк Герберт", 2), ("Урсула Ле Гуин", 0)]:
    author = Author.objects.create(name=name)
    for i in range(count):
        Book.objects.create(title=f"Книга {i}", author=author)

c = client([path("admin/", admin.site.urls)])
c.force_login(User.objects.create_superuser("admin", "admin@example.com", "admin-pass"))
with count_queries() as q:
    html = c.get("/admin/lab/author/").content.decode()
print(re.findall(r'<td class="field-books_count">(.*?)</td>', html))
print("запросов на страницу:", q.count)
```

Число запросов не растёт с числом авторов: подсчёт идёт в том же SQL.

## Что умеет @admin.display
- `description="Книг"` — заголовок колонки. Без него Django возьмёт имя метода: «Books count».
- `boolean=True` — вместо `True` и `False` зелёная галочка и красный крестик.
- `ordering="n_books"` — по колонке можно сортировать кликом. Без `ordering` колонка-метод не сортируется: Django не знает, какому полю базы она соответствует. Мы проверили: у колонки без `ordering` заголовок не кликабельный.
- `empty_value="нет"` — что показать, если метод вернул `None` (по умолчанию прочерк).

`get_queryset` — ещё одна ручка `ModelAdmin`: запрос, из которого строится список. Через неё же добавляют `select_related` или ограничивают видимое: например, сотрудник филиала видит только книги своего филиала.

## Поле связанной модели в колонке
С Django 5.1 в `list_display` можно писать путь через связь: `list_display = ["title", "author__name"]`. Колонка заработала и даже сортируется кликом. Но в тренажёре мы нашли два подвоха. Заголовок Django собрал из самого пути: «Author  name», по-английски и с двумя пробелами, — `verbose_name` поля он не взял. И страница из десяти книг сделала 15 запросов вместо 5: для такой колонки админка не добавила `select_related` сама. С `list_select_related = ["author"]` запросов снова стало 5.

Поэтому в русской админке такую колонку чаще пишут методом: `@admin.display(description="Автор", ordering="author__name")` и `return obj.author.name` внутри, плюс `list_select_related`. Заголовок по-русски, сортировка по имени автора, а запросов не больше, чем без колонки.

## Ссылки и HTML в колонке: format_html
Хочется, чтобы имя автора в списке книг было ссылкой на его страницу в админке. Первая мысль — вернуть из метода строку с HTML: `f'<a href="...">{obj.author.name}</a>'`. Не сработает: админка, как и шаблоны Django из главы 10, экранирует всё, что возвращают колонки. Мы проверили: метод, который вернул `f"<b>{obj.title}</b>"`, показал на странице текст `<b>Солярис</b>` вместе с угловыми скобками.

Правильный инструмент — `format_html`. Он работает как `str.format`, но экранирует подставляемые значения, а сам шаблон считает безопасным HTML:

```python static
from django.urls import reverse
from django.utils.html import format_html


@admin.register(Book)
class BookAdmin(admin.ModelAdmin):
    list_display = ["title", "author_link"]
    list_select_related = ["author"]          # иначе N+1 на obj.author

    @admin.display(description="Автор")
    def author_link(self, obj):
        url = reverse("admin:lab_author_change", args=[obj.author_id])
        return format_html('<a href="{}">{}</a>', url, obj.author.name)
```

Зачем экранирование, если в админке только свои? Данные в базу попадают не только от сотрудников. Мы назвали автора `<script>alert(1)</script>` — так мог бы назваться посетитель в форме отзыва. В колонке получилось `&lt;script&gt;…` — безопасный текст, а не код, который выполнился бы в браузере сотрудника с правами суперпользователя. Подставлять значения в HTML через f-строку и потом объявлять результат безопасным (`mark_safe`) — ровно та дыра, от которой защищает `format_html`.

## Правка в списке
`list_editable = ["is_available"]` превращает колонку в галочки, а внизу появляется кнопка «Сохранить». По нажатию браузер отправляет все строки страницы одной формой, и Django сохраняет изменённые. Удобно для коротких полей вроде «доступна» или «порядок показа». Для длинных текстов — нет: таблица превращается в стену полей ввода.

Ошибки в таких настройках Django ловит при запуске, ещё до первой страницы. Мы собрали три типичные в одном `ModelAdmin`, и проверка выдала:

```text
admin.E040 ModelAdmin must define "search_fields", because it's referenced by BookAdmin.autocomplete_fields.
admin.E116 The value of 'list_filter[0]' refers to 'status', which does not refer to a Field.
admin.E122 The value of 'list_editable[0]' refers to 'is_available', which is not contained in 'list_display'.
```

E116 — опечатка в имени поля фильтра, E122 — редактируемая колонка, которой нет среди колонок, E040 — об автодополнении из следующего урока. Эти сообщения вы увидите в `runserver` и `python manage.py check`, и сервер не запустится, пока их не исправить.

```vs
python: |
  # static
  @admin.display(description="Классика", boolean=True)
  def is_classic(self, obj):
      return obj.year is not None and obj.year < 1970
js: |
  // Своя таблица: вычисляемая колонка — функция рендера
  const columns = [
    { header: "Классика", cell: (book) => (book.year < 1970 ? "✓" : "✗") },
  ];
note: |
  Идея та же, что у колонки с функцией рендера: колонка считается из объекта.
  Разница в том, что метод в админке работает на сервере и может обратиться
  к базе — поэтому за ним нужно следить, чтобы не получить N+1.
```

## Частые ошибки
- **Запрос к базе в методе-колонке.** `obj.books.count()`, `obj.author.name` без `select_related` — N+1. Считайте в `get_queryset`.
- **Колонка-метод без `ordering`.** Библиотекарь кликает по заголовку «Книг» и ничего не происходит.
- **`list_editable` с первой колонкой.** Первая колонка — ссылка на объект; редактировать её нельзя, пока не поменять `list_display_links`.
- **Тяжёлые вычисления в колонке.** Метод работает для каждой строки при каждом открытии списка. Если вычисление дорогое, храните результат в поле и обновляйте при изменениях.

:::think Почему метод-колонку пишут в `ModelAdmin`, а не в модели?
Можно и в модели: `list_display` принимает и методы модели. Разница в смысле. «Классика ли книга» — правило предметной области, оно пригодится и на сайте, и в отчётах. Ему место в модели. «Число книг для колонки админки», которое опирается на `annotate` из `get_queryset`, имеет смысл только внутри этого списка. Ему место в `ModelAdmin`. Хорошее правило: модель знает про данные, `ModelAdmin` — про экран.
:::

```exercise
id: books-count-column
type: code
title: Колонка «Книг»
django: true
prompt: |
  Добавьте в список авторов колонку `books_count` с заголовком «Книг» —
  число книг автора. Колонки списка: `name`, `books_count`.

  Для начала достаточно `obj.books.count()`. Если хотите без N+1 —
  посчитайте в `get_queryset` через `annotate`, как в примере выше.
starter: |
  from django.contrib import admin
  from django.db import models
  from django.db.models import Count
  from django_lab import create_tables


  class Author(models.Model):
      name = models.CharField(max_length=200)

      def __str__(self):
          return self.name


  class Book(models.Model):
      title = models.CharField(max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")


  @admin.register(Author)
  class AuthorAdmin(admin.ModelAdmin):
      list_display = ["name"]


  create_tables(Author, Book)
solution: |
  from django.contrib import admin
  from django.db import models
  from django.db.models import Count
  from django_lab import create_tables


  class Author(models.Model):
      name = models.CharField(max_length=200)

      def __str__(self):
          return self.name


  class Book(models.Model):
      title = models.CharField(max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")


  @admin.register(Author)
  class AuthorAdmin(admin.ModelAdmin):
      list_display = ["name", "books_count"]

      def get_queryset(self, request):
          return super().get_queryset(request).annotate(n_books=Count("books"))

      @admin.display(description="Книг", ordering="n_books")
      def books_count(self, obj):
          return obj.n_books


  create_tables(Author, Book)
check: |
  import re
  from django.contrib.auth.models import User
  from django.urls import path
  from django_lab import client
  counts = {"Станислав Лем": 3, "Фрэнк Герберт": 1, "Урсула Ле Гуин": 0}
  for name, count in counts.items():
      author = Author.objects.create(name=name)
      for i in range(count):
          Book.objects.create(title=f"Книга {i}", author=author)
  c = client([path("admin/", admin.site.urls)])
  c.force_login(User.objects.create_superuser("admin", "admin@example.com", "admin-pass"))
  response = c.get("/admin/lab/author/")
  assert response.status_code == 200, f"Список авторов: ожидали 200, получили {response.status_code}"
  html = response.content.decode()
  assert "column-books_count" in html, "В list_display нет колонки books_count."
  assert ">Книг<" in html, "Заголовок колонки должен быть «Книг»: @admin.display(description=\"Книг\")."
  rows = re.findall(r'<th class="field-name"><a [^>]*>(.*?)</a></th><td class="field-books_count">(.*?)</td>', html)
  got = {name: value for name, value in rows}
  expected = {name: str(count) for name, count in counts.items()}
  assert got == expected, f"Ожидали число книг {expected}, получили {got}"
hints:
  - "Колонка — метод класса `AuthorAdmin` с параметрами `(self, obj)`; его имя добавьте в `list_display`."
  - "Заголовок задаёт декоратор `@admin.display(description=\"Книг\")` над методом."
  - "`@admin.display(description=\"Книг\")` / `def books_count(self, obj): return obj.books.count()` и `list_display = [\"name\", \"books_count\"]`."
explain: |
  Админка вызывает метод для каждой строки и печатает результат в ячейке,
  а `@admin.display` даёт колонке заголовок. С `annotate` в `get_queryset`
  число книг приходит из базы вместе с авторами, и страница делает одно и то
  же число запросов при любом числе авторов.
```

````exercise
id: fix-list-editable
type: fix
title: Правка прямо в списке
django: true
prompt: |
  Хотели отмечать доступность книг прямо в списке, но при запуске проекта
  Django сообщает:

  ```text
  BookAdmin: (admin.E122) The value of 'list_editable[0]'
  refers to 'is_available', which is not contained in 'list_display'.
  ```

  Исправьте `BookAdmin`, чтобы проверка админки проходила, а поле
  `is_available` редактировалось в списке.
starter: |
  from django.contrib import admin
  from django.db import models
  from django_lab import create_tables


  class Book(models.Model):
      title = models.CharField(max_length=200)
      year = models.PositiveIntegerField(null=True, blank=True)
      is_available = models.BooleanField(default=True)


  @admin.register(Book)
  class BookAdmin(admin.ModelAdmin):
      list_display = ["title", "year"]
      list_editable = ["is_available"]


  create_tables(Book)

  # Так Django проверяет настройки админки при запуске проекта
  print(BookAdmin(Book, admin.site).check())
solution: |
  from django.contrib import admin
  from django.db import models
  from django_lab import create_tables


  class Book(models.Model):
      title = models.CharField(max_length=200)
      year = models.PositiveIntegerField(null=True, blank=True)
      is_available = models.BooleanField(default=True)


  @admin.register(Book)
  class BookAdmin(admin.ModelAdmin):
      list_display = ["title", "year", "is_available"]
      list_editable = ["is_available"]


  create_tables(Book)

  # Так Django проверяет настройки админки при запуске проекта
  print(BookAdmin(Book, admin.site).check())
check: |
  from django.contrib.auth.models import User
  from django.urls import path
  from django_lab import client
  errors = BookAdmin(Book, admin.site).check()
  assert errors == [], "Проверка админки всё ещё сообщает: " + "; ".join(f"{e.id} {e.msg}" for e in errors)
  assert "is_available" in BookAdmin.list_editable, "is_available должно остаться в list_editable."
  Book.objects.create(title="Солярис", year=1961)
  c = client([path("admin/", admin.site.urls)])
  c.force_login(User.objects.create_superuser("admin", "admin@example.com", "admin-pass"))
  html = c.get("/admin/lab/book/").content.decode()
  assert 'name="form-0-is_available"' in html, "В списке должна появиться галочка is_available для правки."
hints:
  - "Прочитайте сообщение: поле из `list_editable` должно быть среди колонок."
  - "Добавьте `is_available` в `list_display`, но не первой колонкой — первая остаётся ссылкой."
  - "`list_display = [\"title\", \"year\", \"is_available\"]`."
explain: |
  Редактировать в списке можно только то, что в нём показано, поэтому поле
  из `list_editable` обязано быть в `list_display`. Первой колонкой его
  тоже не поставить (`admin.E124`): первая колонка — ссылка на объект.
  Такие ошибки Django находит при запуске проекта (`manage.py check`).
````

```exercise
id: quiz-column-queries
type: quiz
prompt: |
  В `list_display` автора есть колонка-метод, которая возвращает
  `obj.books.count()`. На странице списка 100 авторов. Сколько **лишних**
  запросов к базе сделает эта колонка?
options:
  - "100"
  - "1"
  - "0: админка сама добавит `select_related`"
  - "2: один для авторов и один для книг"
answer: 0
explain: |
  Метод вызывается для каждой строки, и каждый `obj.books.count()` — свой
  `SELECT COUNT(*)`. Это N+1. `select_related` здесь не поможет: он работает
  для связи «книга → автор», а не «автор → его книги». Решение — `annotate`
  в `get_queryset`, тогда число приходит вместе с авторами.
```

## Итог
- Метод `ModelAdmin` в `list_display` — вычисляемая колонка; `@admin.display` задаёт заголовок, значок, сортировку и пустое значение.
- Запрос к базе в методе-колонке — N+1; считайте в `get_queryset` через `annotate`.
- `list_editable` — правка прямо в списке; поле должно быть в `list_display` и не первым.
- Ошибки настройки админки ловит проверка при запуске и `manage.py check`.

# Форма объекта: fieldsets, readonly и slug {#form}

## Зачем это
Форма редактирования — второй главный экран. По умолчанию админка показывает все поля модели столбиком в порядке объявления. Для модели из пяти полей этого хватает. Для настоящей книги с описанием, ISBN, ценой, датами и служебными отметками получается длинная простыня, где легко случайно поменять то, что менять не стоило.

Поля стоит сгруппировать, служебные — защитить от правки, а рутинные — заполнять автоматически. Но сначала разберёмся, что вообще происходит, когда сотрудник нажимает «Сохранить»: от этого зависят и ошибки, и защита.

## Пример руками: что уходит на сервер при «Сохранить»
Форма в браузере — набор полей с именами. При нажатии кнопки браузер собирает пары «имя = значение» и отправляет их POST-запросом на тот же адрес `/admin/lab/book/1/change/`. Дальше на сервере:

1. Django строит форму модели и проверяет каждое пришедшее значение: тип, длину, обязательность.
2. Если что-то не так — та же страница с ошибками. Мы отправили пустое название и получили ответ `200` с сообщениями «Пожалуйста, исправьте ошибку ниже.» над формой и «Обязательное поле.» у названия. В базе ничего не изменилось.
3. Если всё верно — `save()` модели, запись в историю и ответ `302`: перенаправление на список с сообщением об успехе.

Одна деталь из этого пути удивляет почти всех. Браузер **не отправляет** снятую галочку: поля `is_available` в запросе просто нет. Для Django «поля нет» у галочки означает «нет», то есть `False`. Мы проверили: отправили форму с новым названием и без `is_available`, и книга стала выданной, а история записала «Изменено Название и Доступна.». Поэтому формы админки, отправленные из кода или тестов, должны содержать все поля, иначе галочки молча сбросятся.

## Как это устроено
```python static
@admin.register(Book)
class BookAdmin(admin.ModelAdmin):
    fieldsets = [
        (None, {"fields": ["title", "slug", "author", "year"]}),
        ("Выдача", {"fields": ["is_available", "added_at"]}),
        ("Дополнительно", {"fields": ["description"], "classes": ["collapse"]}),
    ]
    readonly_fields = ["added_at"]
    prepopulated_fields = {"slug": ["title"]}
    autocomplete_fields = ["author"]      # нужен search_fields у AuthorAdmin
```

- `fields = [...]` — какие поля в форме и в каком порядке; `fieldsets` —
  то же, но группами с заголовками (`"classes": ["collapse"]` сворачивает
  группу).
- `readonly_fields` — поле показывается, но не редактируется. Сюда же
  можно вписать метод-колонку, чтобы показать вычисляемое значение.
- `prepopulated_fields` — пока вы печатаете название, браузер заполняет
  slug: «Solaris» → `solaris`. Это делает JavaScript на странице; если
  объект создают из кода, slug нужно задать самим.
- Для `ForeignKey` с тысячами записей выпадающий список неудобен:
  `autocomplete_fields` даёт поиск, `raw_id_fields` — поле для id. Для
  `ManyToMany` (теги) — `filter_horizontal` с двумя списками.

```python django
import re
from django.contrib import admin
from django.contrib.auth.models import User
from django.db import models
from django.urls import path
from django.utils import timezone
from django_lab import client, create_tables


class Book(models.Model):
    title = models.CharField("название", max_length=200)
    slug = models.SlugField(max_length=200)
    is_available = models.BooleanField("доступна", default=True)
    added_at = models.DateTimeField("добавлена", default=timezone.now)

    def __str__(self):
        return self.title


@admin.register(Book)
class BookAdmin(admin.ModelAdmin):
    fieldsets = [
        (None, {"fields": ["title", "slug"]}),
        ("Выдача", {"fields": ["is_available", "added_at"]}),
    ]
    readonly_fields = ["added_at"]
    prepopulated_fields = {"slug": ["title"]}


create_tables(Book)
book = Book.objects.create(title="Солярис", slug="solaris")
c = client([path("admin/", admin.site.urls)])
c.force_login(User.objects.create_superuser("admin", "admin@example.com", "admin-pass"))
html = c.get(f"/admin/lab/book/{book.pk}/change/").content.decode()
print(re.findall(r'class="fieldset-heading">(.*?)</h2>', html))
print('name="title"' in html, 'name="added_at"' in html)
```

Поля `added_at` в форме нет как поля ввода — оно показано текстом.

## readonly защищает и на сервере
Спрятать поле ввода в браузере — мало: POST-запрос можно отправить и без браузера, с любыми полями. Мы так и сделали: отправили форму книги с полем `added_at=2001-01-01 00:00:00`. Ответ — `302`, название сохранилось, а `added_at` осталось прежним. Форма админки просто не содержит поля из `readonly_fields`, и лишнее значение из запроса Django выбрасывает. Это настоящая защита, а не только внешний вид.

## Свои проверки: clean в модели
Проверки типа и обязательности Django делает сам. А правила предметной области — «книга не может выйти в будущем», «справочники не выдают на дом» — пишут в методе `clean()` модели. Форма админки вызывает его при каждом сохранении:

```python static
from django.core.exceptions import ValidationError


class Book(models.Model):
    ...

    def clean(self):
        if self.year is not None and self.year > 2026:
            raise ValidationError({"year": "Книга не может выйти в будущем."})
        if not self.is_available and self.title.startswith("Справочник"):
            raise ValidationError("Справочники не выдают на дом.")
```

Словарь `{"year": ...}` привязывает ошибку к полю: в админке она появилась прямо над полем «год». Строка без поля — общая ошибка формы, она показывается над всеми полями. Мы проверили оба случая: форма вернулась с ответом `200` и нужным текстом, в базе ничего не изменилось.

Правило в `clean()` модели работает в любой форме, построенной из этой модели: в админке, на сайте, в API на формах. Но, как мы видели в главе про ORM, `save()` его не вызывает. `Book.objects.create(title="Будущее", year=2030)` в тренажёре прошёл без ошибок. Если правило должно держаться всегда, его дублируют ограничением `CheckConstraint` в базе.

## Дополнить сохранение: save_model
Иногда при сохранении нужно сделать что-то своё. Частый пример — записать, кто из сотрудников добавил книгу. У `ModelAdmin` для этого есть метод `save_model`, в котором доступен запрос, а значит, и текущий пользователь:

```python static
@admin.register(Book)
class BookAdmin(admin.ModelAdmin):
    readonly_fields = ["added_by"]

    def save_model(self, request, obj, form, change):
        if not change:                     # change=False — объект новый
            obj.added_by = request.user
        super().save_model(request, obj, form, change)
```

`super().save_model(...)` — обычное сохранение, которое сделала бы админка. Не забывайте его вызвать: без него объект не сохранится вовсе. И помните, что `save_model` работает только в админке. Если то же правило нужно и на сайте, ему место в модели или в отдельной функции.

## Связи в форме
Для `ForeignKey` форма по умолчанию рисует выпадающий список всех авторов. Для двадцати авторов — удобно, для двадцати тысяч — страница грузит их все при каждом открытии формы. `autocomplete_fields = ["author"]` заменяет список полем с поиском, которое подгружает варианты по мере ввода. Для этого у админки автора должен быть `search_fields`, иначе проверка при запуске выдаст `admin.E040` — мы видели эту ошибку в прошлом уроке.

```vs
python: |
  # static
  class BookAdmin(admin.ModelAdmin):
      readonly_fields = ["added_at"]
      prepopulated_fields = {"slug": ["title"]}
js: |
  // Своя форма: readonly и автозаполнение — вручную
  <input name="added_at" value={book.addedAt} readOnly />
  <input name="title" onChange={(e) => setSlug(slugify(e.target.value))} />
note: |
  В своей форме и запрет правки, и автозаполнение пишут руками — и
  проверяют на сервере. В админке readonly_fields защищает поле и на
  сервере: значение из запроса для него просто не принимается.
```

## Частые ошибки
- **Отправка формы админки из кода без всех полей.** Отсутствующие галочки станут `False`.
- **`prepopulated_fields` для объектов из кода.** Slug заполняет браузер; при создании через `Book.objects.create(...)` его нужно задать самим.
- **`save_model` без `super()`.** Объект не сохраняется, а сотрудник видит сообщение об успехе.
- **Выпадающий список на тысячи записей.** Медленная форма; нужен `autocomplete_fields` или `raw_id_fields`.

:::think Зачем Django выбрасывает значения readonly-полей из запроса, если в форме их всё равно нет?
Потому что форма в браузере — не граница безопасности. Её можно открыть в инструментах разработчика, дописать поле и отправить, или отправить запрос вообще без браузера. Сервер должен сам решать, что принимать, а не доверять тому, что прислал клиент. Это общее правило веба, и в главе об API оно встретится снова: принимаются только явно разрешённые поля.
:::

```exercise
id: form-fieldsets
type: code
title: Форма книги
django: true
prompt: |
  Настройте форму книги в `BookAdmin`:

  - две группы полей: без заголовка — `title`, `slug`; группа «Выдача» —
    `is_available`, `added_at`;
  - `added_at` только для чтения;
  - `slug` заполняется из `title` автоматически.
starter: |
  from django.contrib import admin
  from django.db import models
  from django.utils import timezone
  from django_lab import create_tables


  class Book(models.Model):
      title = models.CharField(max_length=200)
      slug = models.SlugField(max_length=200)
      is_available = models.BooleanField(default=True)
      added_at = models.DateTimeField(default=timezone.now)

      def __str__(self):
          return self.title


  @admin.register(Book)
  class BookAdmin(admin.ModelAdmin):
      pass


  create_tables(Book)
solution: |
  from django.contrib import admin
  from django.db import models
  from django.utils import timezone
  from django_lab import create_tables


  class Book(models.Model):
      title = models.CharField(max_length=200)
      slug = models.SlugField(max_length=200)
      is_available = models.BooleanField(default=True)
      added_at = models.DateTimeField(default=timezone.now)

      def __str__(self):
          return self.title


  @admin.register(Book)
  class BookAdmin(admin.ModelAdmin):
      fieldsets = [
          (None, {"fields": ["title", "slug"]}),
          ("Выдача", {"fields": ["is_available", "added_at"]}),
      ]
      readonly_fields = ["added_at"]
      prepopulated_fields = {"slug": ["title"]}


  create_tables(Book)
check: |
  import re
  from datetime import datetime, timezone as dt_timezone
  from django.contrib.auth.models import User
  from django.urls import path
  from django_lab import client
  errors = BookAdmin(Book, admin.site).check()
  assert errors == [], "Проверка админки сообщает: " + "; ".join(f"{e.id} {e.msg}" for e in errors)
  added = datetime(2026, 1, 15, 10, 0, tzinfo=dt_timezone.utc)
  book = Book.objects.create(title="Солярис", slug="solaris", added_at=added)
  c = client([path("admin/", admin.site.urls)])
  c.force_login(User.objects.create_superuser("admin", "admin@example.com", "admin-pass"))
  html = c.get(f"/admin/lab/book/{book.pk}/change/").content.decode()
  headings = re.findall(r'class="fieldset-heading">(.*?)</h2>', html)
  assert "Выдача" in headings, f"Ожидали группу полей «Выдача», заголовки групп на странице: {headings}"
  for name in ["title", "slug", "is_available"]:
      assert f'name="{name}"' in html, f"В форме должно быть поле {name}."
  assert 'name="added_at"' not in html, "added_at должно быть только для чтения: добавьте его в readonly_fields."
  assert "prepopulated" in html, "slug должен заполняться из title: prepopulated_fields."
  response = c.post(f"/admin/lab/book/{book.pk}/change/", {
      "title": "Солярис (новое издание)", "slug": "solaris-new", "is_available": "on",
      "added_at": "2000-01-01 00:00:00",
  })
  assert response.status_code == 302, f"Сохранение формы: ожидали перенаправление 302, получили {response.status_code}"
  book.refresh_from_db()
  assert book.title == "Солярис (новое издание)" and book.slug == "solaris-new", "Название и slug должны сохраниться."
  assert book.added_at == added, "added_at не должно меняться из формы — оно только для чтения."
hints:
  - "`fieldsets` — список пар (заголовок, словарь с ключом `\"fields\"`); у первой группы заголовок `None`."
  - "`readonly_fields = [\"added_at\"]`, а автозаполнение — словарь `prepopulated_fields`: поле → откуда брать."
  - "`fieldsets = [(None, {\"fields\": [\"title\", \"slug\"]}), (\"Выдача\", {\"fields\": [\"is_available\", \"added_at\"]})]`, `prepopulated_fields = {\"slug\": [\"title\"]}`."
explain: |
  `fieldsets` раскладывает поля формы по группам с заголовками.
  `readonly_fields` показывает значение текстом и не принимает его из
  запроса — проверка отправила подменённую дату, и она не сохранилась.
  `prepopulated_fields` подключает на странице скрипт, который заполняет
  slug по названию.
```

```exercise
id: predict-checkbox
type: predict
django: true
prompt: Форму книги отправили без поля `is_available`. Что напечатает код?
code: |
  from django.contrib import admin
  from django.contrib.auth.models import User
  from django.db import models
  from django.urls import path
  from django_lab import client, create_tables


  class Book(models.Model):
      title = models.CharField(max_length=200)
      is_available = models.BooleanField(default=True)


  admin.site.register(Book)
  create_tables(Book)
  book = Book.objects.create(title="Дюна")
  c = client([path("admin/", admin.site.urls)])
  c.force_login(User.objects.create_superuser("admin", "admin@example.com", "pass"))

  response = c.post(f"/admin/lab/book/{book.pk}/change/", {"title": "Дюна (новый перевод)"})
  book.refresh_from_db()
  print(response.status_code)
  print(book.title)
  print(book.is_available)
answer: |
  302
  Дюна (новый перевод)
  False
explain: |
  Форма прошла проверку, поэтому ответ — перенаправление `302` на список.
  Название сохранилось. А `is_available` стало `False`: браузер не отправляет
  снятую галочку, и отсутствие поля Django понимает как «нет».
```

```exercise
id: quiz-readonly-server
type: quiz
prompt: |
  В `BookAdmin` указано `readonly_fields = ["added_at"]`. Сотрудник отправил
  POST-запрос формы книги, дописав руками `added_at=2001-01-01 00:00:00`.
  Что произойдёт?
options:
  - "Книга сохранится, а `added_at` останется прежним"
  - "`added_at` изменится: readonly работает только в браузере"
  - "Ответ 403: попытка изменить защищённое поле"
  - "Ошибка проверки формы «Поле только для чтения»"
answer: 0
explain: |
  Поля из `readonly_fields` в форме админки нет, поэтому лишнее значение из
  запроса Django просто не читает. Остальные поля сохранятся как обычно,
  без ошибок и без 403.
```

## Итог
- При «Сохранить» браузер отправляет POST; неверные данные — та же страница с ошибками, верные — `302` на список.
- Снятая галочка не отправляется и становится `False`.
- `fields` — состав и порядок формы, `fieldsets` — группы с заголовками.
- `readonly_fields` — показать без правки; сервер такие значения не принимает.
- `save_model` — своё действие при сохранении с доступом к `request.user`; не забыть `super()`.
- `prepopulated_fields` — slug из названия в браузере; большие связи — `autocomplete_fields`.

# Inlines: книги на странице автора {#inlines}

## Зачем это
Поступила коробка: пять новых книг одного автора. Без вложенных таблиц библиотекарь пять раз открывает форму новой книги и каждый раз выбирает автора из списка. Удобнее открыть страницу автора и вписать пять строк в таблицу его книг, а сохранить всё одной кнопкой.

Для этого в админке есть inlines — вложенные таблицы связанных объектов. В этом уроке подключим их, а потом разберём, как устроена такая форма внутри: как сервер понимает, какие строки новые, какие изменены, а какие нужно удалить. Это пригодится, если вы когда-нибудь будете отправлять такую форму из тестов или делать похожую на своём сайте.

## Как это устроено
Inline описывает связанную модель (у которой есть `ForeignKey` на
текущую) и подключается к `ModelAdmin` через `inlines`:

```python static
class BookInline(admin.TabularInline):   # строки таблицы; StackedInline — блоки друг под другом
    model = Book
    extra = 1                            # пустых строк для новых книг
    fields = ["title", "year", "is_available"]
    show_change_link = True              # ссылка на полную форму книги


@admin.register(Author)
class AuthorAdmin(admin.ModelAdmin):
    inlines = [BookInline]
```

На странице автора появится таблица его книг плюс `extra` пустых строк.
Сохраняется всё одной кнопкой: автор и все книги.

Технически inline — это formset: набор однотипных форм с общим префиксом.
Префикс берётся из `related_name`, поэтому поля называются `books-0-title`,
`books-1-title`, а служебное поле `books-TOTAL_FORMS` хранит число форм.

```python django
import re
from django.contrib import admin
from django.contrib.auth.models import User
from django.db import models
from django.urls import path
from django_lab import client, create_tables


class Author(models.Model):
    name = models.CharField(max_length=200)

    def __str__(self):
        return self.name


class Book(models.Model):
    title = models.CharField(max_length=200)
    author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
    year = models.PositiveIntegerField(null=True, blank=True)

    def __str__(self):
        return self.title


class BookInline(admin.TabularInline):
    model = Book
    extra = 1
    fields = ["title", "year"]


@admin.register(Author)
class AuthorAdmin(admin.ModelAdmin):
    inlines = [BookInline]


create_tables(Author, Book)
lem = Author.objects.create(name="Станислав Лем")
Book.objects.create(title="Солярис", author=lem, year=1961)
Book.objects.create(title="Эдем", author=lem, year=1959)

c = client([path("admin/", admin.site.urls)])
c.force_login(User.objects.create_superuser("admin", "admin@example.com", "admin-pass"))
html = c.get(f"/admin/lab/author/{lem.pk}/change/").content.decode()
print(re.findall(r'name="books-TOTAL_FORMS" value="(\d+)"', html))
print(re.findall(r'name="books-\d+-title"[^>]*value="([^"]*)"', html))
```

## Пример руками: служебная форма
Кроме полей самих книг, на странице автора есть четыре скрытых поля. Их называют служебной формой (management form). Для автора с одной книгой и `extra = 1` мы увидели такие значения:

| Поле | Значение | Смысл |
|---|---|---|
| `books-TOTAL_FORMS` | 2 | всего строк в таблице: одна книга + одна пустая |
| `books-INITIAL_FORMS` | 1 | сколько из них — уже существующие книги |
| `books-MIN_NUM_FORMS` | 0 | нижняя граница из настроек inline |
| `books-MAX_NUM_FORMS` | 1000 | верхняя граница из настроек inline |

По этим числам сервер разбирает пришедший POST. Строки с номерами меньше `INITIAL_FORMS` — существующие книги: у каждой есть скрытое поле `books-0-id` с номером книги, и Django обновит её. Остальные строки — новые: если в них что-то вписано, Django создаст книгу и сам подставит автора. Пустые новые строки пропускаются. А строка с отмеченной галочкой `books-0-DELETE` будет удалена.

Мы прошли все три случая в тренажёре, отправляя POST на страницу автора:

- заполнили вторую строку («Эдем», 1959) — книга появилась, ответ `302`;
- отметили `DELETE` у «Солярис» — книга удалена, у автора остался «Эдем»;
- вписали в год слово «тысяча» и заодно поменяли имя автора — ответ `200`, та же страница с ошибкой «Введите целое число.» у этой строки, и ничего не сохранилось: ни новое имя автора, ни новая книга.

Последнее важно: форма автора и все строки сохраняются вместе. Если ошибка хоть в одной строке, не сохраняется ничего.

## Настройки inline
- `extra` — сколько пустых строк для новых объектов. По умолчанию **3**: если не задать, под книгами всегда будут три пустые строки.
- `max_num` и `min_num` — сколько строк допустимо всего. Например, у книги не больше трёх обложек.
- `can_delete = False` — убрать галочку удаления.
- `show_change_link = True` — ссылка из строки на полную форму объекта, если в таблице видны не все поля.
- `TabularInline` — строки таблицы, удобно для коротких объектов. `StackedInline` — каждая строка как маленькая форма, для объектов с длинными полями.

Inline работает и со связью «многие ко многим». Чтобы ставить теги книге прямо на её странице, указывают промежуточную модель: `model = Book.tags.through`.

## Только в одну сторону
Inline показывает объекты, которые ссылаются на текущий: книги ссылаются на автора, поэтому книги можно вложить в страницу автора. Наоборот не выйдет. Мы попробовали вложить автора в страницу книги и получили при проверке `admin.E202 'lab.Author' has no ForeignKey to 'lab.Book'.` У книги один автор, и для него на форме книги уже есть поле выбора. Если хочется править имя автора, не уходя со страницы книги, рядом с полем есть значок карандаша: он открывает форму автора во всплывающем окне.

## Когда связанных объектов много
У плодовитого автора двести книг, и inline с двумя сотнями строк превращает страницу автора в тяжёлую простыню. Тогда вместо inline ставят ссылку на список книг, отфильтрованный по автору: `/admin/lab/book/?author__id__exact=1`. Мы проверили — список открылся только с книгами этого автора, даже без `list_filter` в `BookAdmin`. Ссылку удобно показать колонкой-методом с `format_html` из позапрошлого урока.

Но не любой фильтр можно написать в адресе руками. Запрос `/admin/lab/book/?author__name=Станислав Лем` админка отклонила с кодом `400`. Она разрешает только фильтры, которые объявлены в `list_filter`, и простые ссылки по номеру связанного объекта. Это защита: иначе сотрудник с доступом к книгам мог бы подбирать фильтры по полям связанных моделей — например, по хешу пароля пользователя — и узнавать то, что ему видеть не положено.

```vs
python: |
  # static
  class BookInline(admin.TabularInline):
      model = Book
      extra = 1


  class AuthorAdmin(admin.ModelAdmin):
      inlines = [BookInline]
js: |
  // Своя форма автора с вложенными книгами (react-hook-form)
  const { fields, append } = useFieldArray({ control, name: "books" });
  // + API, который в одной транзакции сохраняет автора и его книги
note: |
  Вложенный список в своём интерфейсе — это массив полей на фронтенде и
  отдельная логика сохранения на сервере. В админке это класс из трёх
  строк: формы, проверка и сохранение берутся из модели.
```

## Частые ошибки
- **Забыли `extra`.** Три пустые строки под каждой таблицей выглядят как недоделанные книги.
- **Inline на тысячи объектов.** У популярного автора двести книг — и все двести строк грузятся на страницу автора при каждом открытии. Для больших связей лучше ссылка на отфильтрованный список: `/admin/lab/book/?author__id__exact=1`.
- **Отправка формы с inline из кода без служебной формы.** Мы отправили только имя автора, и страница вернулась с ошибкой: «Данные ManagementForm отсутствуют или были подделаны. Отсутствующие поля: books-TOTAL_FORMS, books-INITIAL_FORMS.» Имя при этом не сохранилось.
- **Ожидание частичного сохранения.** Ошибка в одной строке отменяет сохранение всей страницы.

:::think Зачем серверу `TOTAL_FORMS`, если он может просто посчитать пришедшие поля?
Пустые строки и снятые галочки браузер не отправляет, поэтому по пришедшим полям не понять, сколько строк было на странице на самом деле. Строку, где всё пусто, нельзя отличить от строки, которой не было. Служебная форма сообщает это явно.

А вот границам из запроса сервер не верит. Мы отправили `books-MAX_NUM_FORMS=1` и две новые книги — сохранились обе. Настоящий предел (`max_num`, по умолчанию 1000) сервер берёт из своего кода, а поле на странице нужно только её скрипту: на пределе он прячет кнопку добавления строки. Запрос с `books-TOTAL_FORMS=100000` вернулся с ошибкой «Пожалуйста, отправьте не больше 1000 форм.» Сто тысяч форм сервер при этом и не строит: больше 2000 (`absolute_max`, это `max_num` + 1000) он не создаёт, какое бы число ни пришло. Так один поддельный запрос не может занять всю память сервера.
:::

```exercise
id: quiz-inline-extra
type: quiz
prompt: |
  У `BookInline` стоит `extra = 3`, у автора 2 книги. Сколько строк-форм
  будет в таблице книг на странице автора?
options:
  - "5"
  - "3"
  - "2"
  - "6"
answer: 0
explain: |
  Inline показывает формы для всех существующих книг (2) и добавляет `extra`
  пустых (3). Пустые строки, которые не заполнили, при сохранении
  пропускаются.
```

```exercise
id: author-inline
type: code
title: Книги на странице автора
django: true
prompt: |
  Сделайте так, чтобы на странице автора в админке была таблица его книг:

  - `BookInline` — табличный inline для `Book`, без пустых строк (`extra = 0`),
    поля `title` и `year`;
  - `AuthorAdmin` подключает `BookInline`.
starter: |
  from django.contrib import admin
  from django.db import models
  from django_lab import create_tables


  class Author(models.Model):
      name = models.CharField(max_length=200)

      def __str__(self):
          return self.name


  class Book(models.Model):
      title = models.CharField(max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
      year = models.PositiveIntegerField(null=True, blank=True)
      is_available = models.BooleanField(default=True)

      def __str__(self):
          return self.title


  @admin.register(Author)
  class AuthorAdmin(admin.ModelAdmin):
      pass


  create_tables(Author, Book)
solution: |
  from django.contrib import admin
  from django.db import models
  from django_lab import create_tables


  class Author(models.Model):
      name = models.CharField(max_length=200)

      def __str__(self):
          return self.name


  class Book(models.Model):
      title = models.CharField(max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
      year = models.PositiveIntegerField(null=True, blank=True)
      is_available = models.BooleanField(default=True)

      def __str__(self):
          return self.title


  class BookInline(admin.TabularInline):
      model = Book
      extra = 0
      fields = ["title", "year"]


  @admin.register(Author)
  class AuthorAdmin(admin.ModelAdmin):
      inlines = [BookInline]


  create_tables(Author, Book)
check: |
  import re
  from django.contrib.auth.models import User
  from django.urls import path
  from django_lab import client
  assert "BookInline" in globals(), "Объявите класс BookInline."
  assert issubclass(BookInline, admin.TabularInline), "BookInline должен наследоваться от admin.TabularInline."
  lem = Author.objects.create(name="Станислав Лем")
  herbert = Author.objects.create(name="Фрэнк Герберт")
  Book.objects.create(title="Солярис", author=lem, year=1961)
  Book.objects.create(title="Эдем", author=lem, year=1959)
  Book.objects.create(title="Дюна", author=herbert, year=1965)
  c = client([path("admin/", admin.site.urls)])
  c.force_login(User.objects.create_superuser("admin", "admin@example.com", "admin-pass"))
  html = c.get(f"/admin/lab/author/{lem.pk}/change/").content.decode()
  total = re.findall(r'name="books-TOTAL_FORMS" value="(\d+)"', html)
  assert total, "На странице автора нет таблицы книг: подключите BookInline через inlines."
  assert total == ["2"], f"У Лема 2 книги и extra = 0, значит форм должно быть 2, а их {total[0]}"
  titles = sorted(re.findall(r'name="books-\d+-title"[^>]*value="([^"]*)"', html))
  assert titles == ["Солярис", "Эдем"], f"В таблице должны быть книги Лема, получили {titles}"
  assert 'name="books-0-year"' in html, "В таблице книг должно быть поле year."
  assert 'name="books-0-is_available"' not in html, "В таблице книг должны быть только поля title и year."
hints:
  - "Inline — класс от `admin.TabularInline` с атрибутом `model`; к автору его подключают списком `inlines`."
  - "Пустые строки задаёт `extra`, состав колонок — `fields`."
  - "`class BookInline(admin.TabularInline):` / `model = Book` / `extra = 0` / `fields = [\"title\", \"year\"]`, а в `AuthorAdmin` — `inlines = [BookInline]`."
explain: |
  Inline находит связь `Book.author` сам и показывает на странице автора
  только его книги. `extra = 0` убирает пустые строки, `fields` ограничивает
  колонки. Число форм видно по служебному полю `books-TOTAL_FORMS`.
```

```exercise
id: quiz-total-forms
type: quiz
prompt: |
  У автора три книги, в `BookInline` указано `extra = 2`. Какое значение
  будет у скрытого поля `books-TOTAL_FORMS` на странице автора?
options:
  - "5"
  - "3"
  - "2"
  - "1000"
answer: 0
explain: |
  `TOTAL_FORMS` — все строки таблицы: три существующие книги и две пустые
  строки для новых. `INITIAL_FORMS` при этом будет 3, а 1000 — это
  `MAX_NUM_FORMS`, верхняя граница.
```

## Итог
- Inline — таблица связанных объектов на странице родителя: `TabularInline` или `StackedInline`.
- `model`, `extra` (по умолчанию 3), `fields`, `max_num`, `show_change_link` — главные настройки.
- Внутри это formset: служебная форма `TOTAL_FORMS` и `INITIAL_FORMS`, строки `books-N-…`, удаление через `books-N-DELETE`.
- Родитель и все строки сохраняются вместе; ошибка в одной строке отменяет всё.

# Действия над выбранными объектами {#actions}

## Зачем это
Вернулась партия книг из филиала: двадцать штук нужно отметить доступными. По одной — это двадцать раз открыть форму, поставить галочку, сохранить. Действие (action) делает это за раз: отметили книги галочками в списке, выбрали действие в выпадающем меню, нажали «Выполнить».

Одно действие есть в каждом списке с самого начала — «Удалить выбранные». В этом уроке посмотрим, как оно устроено (у него есть страница подтверждения, и это не случайность), и напишем свои действия.

## Пример руками: путь одного действия
Что происходит, когда библиотекарь выбрал две книги и действие «Отметить как выданные»:

1. Браузер отправляет POST на адрес списка `/admin/lab/book/` с полями `action=mark_taken` и `_selected_action` — по одному на каждую выбранную книгу (номера 1 и 2).
2. Django проверяет, что такое действие есть и что у сотрудника есть на него право.
3. Из номеров собирается QuerySet `Book.objects.filter(pk__in=[1, 2])`, и вызывается ваш метод.
4. Метод делает работу и оставляет сообщение. Ответ — перенаправление `302` обратно на список, где сообщение и показывается.

Если ничего не выбрать и нажать «Выполнить», до метода дело не дойдёт. Мы проверили: админка вернула список с предупреждением «Чтобы произвести действия над объектами, необходимо их выбрать. Объекты не были изменены.»

## Как это устроено
Действие — метод `ModelAdmin` с декоратором `@admin.action`. Он получает
запрос и QuerySet выбранных объектов. `message_user` показывает
сообщение над списком.

```python static
from django.contrib import admin, messages


@admin.register(Book)
class BookAdmin(admin.ModelAdmin):
    actions = ["mark_taken"]

    @admin.action(description="Отметить как выданные")
    def mark_taken(self, request, queryset):
        updated = queryset.update(is_available=False)
        self.message_user(request, f"Отмечено выданными: {updated}", messages.SUCCESS)
```

Встроенное действие «Удалить выбранные» есть всегда (если есть право на
удаление). Для браузера действие — это POST на страницу списка с полями
`action` и `_selected_action`. Так его и вызывают в тестах:

```python django
import re
from django.contrib import admin, messages
from django.contrib.auth.models import User
from django.db import models
from django.urls import path
from django_lab import client, create_tables


class Book(models.Model):
    title = models.CharField(max_length=200)
    is_available = models.BooleanField(default=True)

    def __str__(self):
        return self.title


@admin.register(Book)
class BookAdmin(admin.ModelAdmin):
    list_display = ["title", "is_available"]
    actions = ["mark_taken"]

    @admin.action(description="Отметить как выданные")
    def mark_taken(self, request, queryset):
        updated = queryset.update(is_available=False)
        self.message_user(request, f"Отмечено выданными: {updated}", messages.SUCCESS)


create_tables(Book)
dune = Book.objects.create(title="Дюна")
solaris = Book.objects.create(title="Солярис")
Book.objects.create(title="Эдем")

c = client([path("admin/", admin.site.urls)])
c.force_login(User.objects.create_superuser("admin", "admin@example.com", "admin-pass"))
response = c.post(
    "/admin/lab/book/",
    {"action": "mark_taken", "_selected_action": [dune.pk, solaris.pk]},
    follow=True,               # пройти по перенаправлению обратно к списку
)
html = response.content.decode()
print(re.findall(r'<li class="success">(.*?)</li>', html))
print(list(Book.objects.order_by("title").values_list("title", "is_available")))
```

## Все страницы сразу
Список показывает 100 строк на странице, а выдать нужно все 250 книг филиала. Если отметить галочкой в заголовке все строки страницы, над таблицей появляется ссылка «Выбрать все … (250)». Нажатие добавляет в форму поле `select_across=1`, и действие получает не отмеченные строки, а **все** объекты, подходящие под текущие фильтры и поиск. Мы проверили на 25 книгах при `list_per_page = 10`: отправили десять номеров с `select_across=1`, и сообщение было «Выдано: 25». Удобно и опасно одновременно: перед таким действием стоит проверить, какой фильтр включён.

## Удаление: два шага, а не один
Встроенное «Удалить выбранные книги» работает иначе, чем наше действие. Первый POST ничего не удаляет. Мы проверили: после него в базе по-прежнему три книги, а в ответе — страница «Вы уверены?» с разделами «Краткая статистика» и «Объекты». На ней перечислено всё, что удалится вместе с книгами: например, отзывы, которые связаны с ними через `CASCADE`. В форме этой страницы есть скрытое поле `post=yes`. Только второй POST, уже с этим полем, удаляет книги, и над списком появляется «Успешно удалены 2 книги.».

Почему так? Удаление необратимо, а каскад может унести гораздо больше, чем видно в списке. Страница подтверждения показывает последствия до того, как они случились. Свои действия с необратимыми последствиями тоже стоит делать с подтверждением или хотя бы с понятным сообщением о результате.

## Действие может вернуть файл
Обычно действие ничего не возвращает, и админка перенаправляет обратно к списку. Но если метод вернул ответ (`HttpResponse`), админка отдаст браузеру именно его. Так делают выгрузки: выбрали книги — получили таблицу для отчёта.

```python static
import csv

from django.http import HttpResponse


@admin.register(Book)
class BookAdmin(admin.ModelAdmin):
    actions = ["export_csv"]

    @admin.action(description="Выгрузить в CSV")
    def export_csv(self, request, queryset):
        response = HttpResponse(content_type="text/csv; charset=utf-8")
        response["Content-Disposition"] = 'attachment; filename="books.csv"'
        writer = csv.writer(response)
        writer.writerow(["Название", "Год"])
        for book in queryset.order_by("title"):
            writer.writerow([book.title, book.year or ""])
        return response
```

`HttpResponse` умеет то же, что файл: в него можно писать, поэтому `csv.writer` работает с ним напрямую. Заголовок `Content-Disposition: attachment` говорит браузеру «сохрани как файл `books.csv`», а не «покажи на странице». Мы выбрали «Солярис» и «Дюну» (у неё год не указан) и получили ответ `200` с таким содержимым:

```text
Название,Год
Дюна,
Солярис,1961
```

Строки в CSV-файле разделены парой символов `\r\n`, как требует формат: модуль `csv` делает это сам. Если файл будут открывать в Excel, в его начало обычно пишут метку кодировки (BOM): `response.write(codecs.BOM_UTF8)` до первой строки. Без неё Excel может принять русские буквы за другую кодировку.

## Права на действия
Действие видно не всем. Встроенное удаление появляется только у тех, у кого есть право удалять. Для своих действий право указывают в декораторе:

```python static
@admin.action(description="Отметить как выданные", permissions=["change"])
def mark_taken(self, request, queryset):
    ...
```

Мы проверили: сотрудник, которому разрешён только просмотр книг, не увидел в выпадающем меню ни «Удалить выбранные», ни нашего действия, а суперпользователь увидел оба. Без `permissions` действие увидит любой сотрудник, который может открыть список, — даже тот, кому нельзя ничего менять.

```vs
python: |
  # static
  @admin.action(description="Отметить как выданные")
  def mark_taken(self, request, queryset):
      updated = queryset.update(is_available=False)
      self.message_user(request, f"Отмечено выданными: {updated}")
js: |
  // Своя массовая операция: эндпоинт + чекбоксы + кнопка + уведомление
  app.post("/admin/books/mark-taken", async (req, res) => {
    const { count } = await prisma.book.updateMany({
      where: { id: { in: req.body.ids } },
      data: { isAvailable: false },
    });
    res.json({ message: `Отмечено выданными: ${count}` });
  });
note: |
  В своём интерфейсе массовую операцию пишут целиком: эндпоинт, чекбоксы,
  кнопку и уведомление. В админке пишется только сама операция над
  queryset — выбор строк, выпадающий список и сообщение уже есть.
```

:::trap update() не вызывает save()
`queryset.update(...)` — один SQL-запрос: переопределённый `save()`
модели и сигналы не сработают. Если они важны, пройдите циклом и
сохраните каждый объект — для действия над десятком записей это нормально.
:::

## Частые ошибки
- **Действие без `permissions`.** Сотрудник «только для чтения» сможет массово менять данные через действие.
- **Нет сообщения о результате.** Сотрудник нажал «Выполнить», страница перезагрузилась — сработало или нет? `message_user` с числом изменённых объектов снимает вопрос.
- **Тяжёлая работа прямо в действии.** «Разослать письма тысяче читателей» внутри действия держит запрос минутами и упирается в тайм-аут сервера. Такую работу ставят в очередь фоновых задач — этому посвящена глава про Celery.
- **`update()` там, где важен `save()`.** Если в `save()` модели есть логика, массовый `update()` её обойдёт.

:::think Почему действие получает QuerySet, а не список объектов?
QuerySet — это ещё не загруженные данные, а описание выборки. Действие может сразу сделать с ним `update()` или `delete()` одним запросом к базе, не загружая сами объекты. Если выбрано 500 книг, это один `UPDATE` вместо 500 загрузок и 500 сохранений. А если объекты всё-таки нужны по одному, достаточно пройти по QuerySet циклом.
:::

```exercise
id: admin-actions
type: code
title: Выдать и вернуть
django: true
prompt: |
  Добавьте в `BookAdmin` два действия:

  - `mark_taken` с подписью «Отметить как выданные» — ставит выбранным
    книгам `is_available=False` и сообщает `Выдано книг: N`;
  - `mark_available` с подписью «Отметить как доступные» — ставит
    `is_available=True` и сообщает `Возвращено книг: N`.
starter: |
  from django.contrib import admin, messages
  from django.db import models
  from django_lab import create_tables


  class Book(models.Model):
      title = models.CharField(max_length=200)
      is_available = models.BooleanField(default=True)

      def __str__(self):
          return self.title


  @admin.register(Book)
  class BookAdmin(admin.ModelAdmin):
      list_display = ["title", "is_available"]


  create_tables(Book)
solution: |
  from django.contrib import admin, messages
  from django.db import models
  from django_lab import create_tables


  class Book(models.Model):
      title = models.CharField(max_length=200)
      is_available = models.BooleanField(default=True)

      def __str__(self):
          return self.title


  @admin.register(Book)
  class BookAdmin(admin.ModelAdmin):
      list_display = ["title", "is_available"]
      actions = ["mark_taken", "mark_available"]

      @admin.action(description="Отметить как выданные")
      def mark_taken(self, request, queryset):
          updated = queryset.update(is_available=False)
          self.message_user(request, f"Выдано книг: {updated}", messages.SUCCESS)

      @admin.action(description="Отметить как доступные")
      def mark_available(self, request, queryset):
          updated = queryset.update(is_available=True)
          self.message_user(request, f"Возвращено книг: {updated}", messages.SUCCESS)


  create_tables(Book)
check: |
  from django.contrib.auth.models import User
  from django.urls import path
  from django_lab import client
  books = [Book.objects.create(title=title) for title in ["Дюна", "Солярис", "Эдем", "Пикник на обочине"]]
  c = client([path("admin/", admin.site.urls)])
  c.force_login(User.objects.create_superuser("admin", "admin@example.com", "admin-pass"))
  html = c.get("/admin/lab/book/").content.decode()
  for name, label in [("mark_taken", "Отметить как выданные"), ("mark_available", "Отметить как доступные")]:
      assert f'value="{name}"' in html, f"В списке действий нет {name}: добавьте его в actions."
      assert label in html, f"У действия {name} должна быть подпись «{label}»."

  def run(action, selected):
      response = c.post("/admin/lab/book/", {"action": action, "_selected_action": [b.pk for b in selected]}, follow=True)
      assert response.status_code == 200, f"Действие {action}: ожидали 200, получили {response.status_code}"
      return response.content.decode()

  html = run("mark_taken", books[:3])
  assert "Выдано книг: 3" in html, "После выдачи трёх книг ожидали сообщение «Выдано книг: 3»."
  available = sorted(Book.objects.filter(is_available=True).values_list("title", flat=True))
  assert available == ["Пикник на обочине"], f"Доступной должна остаться только невыбранная книга, а доступны {available}"
  html = run("mark_available", books[1:2])
  assert "Возвращено книг: 1" in html, "После возврата одной книги ожидали сообщение «Возвращено книг: 1»."
  assert Book.objects.get(pk=books[1].pk).is_available, "«Солярис» должен снова стать доступным."
  assert not Book.objects.get(pk=books[0].pk).is_available, "Невыбранные книги трогать нельзя."
hints:
  - "Действие — метод `(self, request, queryset)` с декоратором `@admin.action(description=...)`; имена методов перечислите в `actions`."
  - "`queryset.update(...)` возвращает число изменённых строк — его и подставьте в сообщение `self.message_user(request, ...)`."
  - "`actions = [\"mark_taken\", \"mark_available\"]` и `updated = queryset.update(is_available=False)` / `self.message_user(request, f\"Выдано книг: {updated}\")`."
explain: |
  Админка сама рисует галочки и выпадающий список действий, а при выполнении
  передаёт в метод QuerySet выбранных строк. `update()` меняет их одним
  запросом и возвращает число строк, а `message_user` показывает результат
  над списком.
```

```exercise
id: quiz-delete-two-steps
type: quiz
prompt: |
  Сотрудник выбрал две книги и запустил «Удалить выбранные книги». Что
  произойдёт после этого первого POST-запроса?
options:
  - "Откроется страница подтверждения, книги пока на месте"
  - "Книги удалятся, над списком появится сообщение"
  - "Книги удалятся вместе со всеми книгами их авторов"
  - "Ничего: удалять можно только по одной книге"
answer: 0
explain: |
  Встроенное удаление идёт в два шага. Первый POST показывает страницу
  «Вы уверены?» со списком всего, что удалится, включая связанные объекты.
  Удаление происходит только после второго POST с полем `post=yes`.
```

## Итог
- Действие — метод `(self, request, queryset)` с `@admin.action(description=...)`, имя — в `actions`.
- `message_user(request, text, level)` — сообщение над списком.
- Для браузера это POST со списком `_selected_action`; без выбранных объектов метод не вызывается.
- Встроенное удаление — с подтверждением: первый POST показывает последствия, второй удаляет.
- `permissions=["change"]` прячет действие от тех, у кого нет права.
- `queryset.update()` быстрый, но обходит `save()` и сигналы.

# Права: кто что может {#permissions}

## Зачем это
В библиотеке работают разные люди. Библиотекарь добавляет книги и отмечает выдачи. Стажёр только смотрит каталог. Заведующая может всё, включая удаление. А выданные книги лучше не удалять никому, пока их не вернули, иначе потеряется история выдачи.

Если всем дать `is_superuser`, любая ошибка стажёра может стоить каталога. Права админки позволяют выдать каждому ровно то, что нужно для работы. В этом уроке разберём три уровня прав, группы, одну неочевидную ловушку с кешем прав и запреты, которые действуют даже на суперпользователя.

## Пример руками: таблица прав
Для каждой модели команда `migrate` создаёт четыре права. В нашем учебном проекте для двух моделей приложения `library` их восемь:

| Право | Название | Что разрешает |
|---|---|---|
| `library.add_book` | Can add book | добавлять книги |
| `library.change_book` | Can change book | менять книги |
| `library.delete_book` | Can delete book | удалять книги |
| `library.view_book` | Can view book | смотреть книги |
| `library.add_author` … `library.view_author` | | то же для авторов |

Теперь разложим людей библиотеки по правам:

| Кто | `is_staff` | Права на книги |
|---|---|---|
| стажёр | да | view |
| библиотекарь | да | view, add, change |
| заведующая | да | `is_superuser` — всё |
| читатель сайта | нет | никаких: в админку не входит |

Права выдают по одному пользователю или группе. Группа «Библиотекари» с правами view, add и change удобнее: новому сотруднику достаточно добавить её, а не перечислять права заново.

## Как это устроено
Уровни доступа:

- `is_staff` — может войти в админку;
- `is_superuser` — может всё;
- **права на модели** — для каждой модели `migrate` создаёт четыре:
  `add_book`, `change_book`, `delete_book`, `view_book`. Их выдают
  пользователям или группам (группа «Библиотекари» с нужным набором прав).

В тренажёре нет `migrate` для моделей `lab`, поэтому четыре права для книги мы создадим сами — так же, как это делает `migrate`. Дальше всё как в проекте: группа, сотрудник, проверка прав и страницы админки.

```python django
from django.contrib import admin
from django.contrib.auth.models import Group, Permission, User
from django.contrib.contenttypes.models import ContentType
from django.db import models
from django.urls import path
from django_lab import client, create_tables


class Book(models.Model):
    title = models.CharField(max_length=200)

    def __str__(self):
        return self.title


admin.site.register(Book)
create_tables(Book)
book = Book.objects.create(title="Солярис")

# то, что в проекте делает migrate
book_type = ContentType.objects.get_for_model(Book)
for action in ["add", "change", "delete", "view"]:
    Permission.objects.create(codename=f"{action}_book", name=f"Can {action} book", content_type=book_type)

librarians = Group.objects.create(name="Библиотекари")
librarians.permissions.add(*Permission.objects.filter(codename__in=["view_book", "change_book"]))
anna = User.objects.create_user("anna", password="anna-pass", is_staff=True)
anna.groups.add(librarians)
anna = User.objects.get(username="anna")       # перечитать: права кешируются
print(anna.has_perm("lab.change_book"), anna.has_perm("lab.delete_book"))

c = client([path("admin/", admin.site.urls)])
c.force_login(anna)
print("список:", c.get("/admin/lab/book/").status_code)
print("новая книга:", c.get("/admin/lab/book/add/").status_code)
print("удаление:", c.get(f"/admin/lab/book/{book.pk}/delete/").status_code)
```

Анна может смотреть и менять книги (`200` на списке), но не добавлять и не удалять (`403`). В её списке нет кнопки «Добавить» и действия «Удалить выбранные»: админка прячет то, на что нет права.

## Ловушка: права кешируются
Строку с `User.objects.get(...)` в примере мы написали не просто так. Первая проверка `has_perm` у пользователя запоминает все его права в самом объекте, чтобы не ходить в базу каждый раз. Мы проверили без перечитывания: `anna.has_perm("lab.change_book")` дал `False`, потом Анну добавили в группу, и тот же объект снова ответил `False`. Перечитанный из базы объект ответил `True`.

В обычной работе это незаметно: каждый запрос к сайту загружает пользователя заново. А в тестах и скриптах, где один объект живёт долго, права, выданные «на ходу», не видны, пока объект не перечитать.

## Только просмотр — это правда только просмотр
Право `view` без `change` превращает форму в страницу для чтения. Мы дали сотруднику только `view_book`: на странице книги нет ни одного поля ввода, название показано текстом. А когда мы всё же отправили POST с новым названием, админка ответила `403`, и название в базе не изменилось. Как и с `readonly_fields`, защита работает на сервере, а не только в браузере.

## Те же права на страницах сайта
Права пользователей — общий механизм Django, а не часть админки. Их можно проверять в любой view. Есть два способа: спросить `request.user.has_perm("library.change_book")` внутри функции или поставить декоратор:

```python static
from django.contrib.auth.decorators import permission_required


@permission_required("library.change_book", raise_exception=True)
def edit_book(request, pk):
    ...
```

С `raise_exception=True` пользователь без права получит `403`. Без него Django перенаправит на страницу входа: в тренажёре это был `302` на `/accounts/login/?next=/edit2/`. Перенаправление уместно для гостя, который просто не вошёл, а вошедшему сотруднику без права честнее ответить `403`. Суперпользователь проходит любую такую проверку.

## Свои правила поверх прав
Поверх этого `ModelAdmin` может ужесточить правила методами
`has_add_permission(request)`, `has_change_permission(request, obj=None)`,
`has_delete_permission(request, obj=None)`, `has_view_permission(...)`.
Они действуют на всех, **включая суперпользователя**. Если `obj` передан —
вопрос про конкретный объект, если `None` — про модель в целом.

```python django
from django.contrib import admin
from django.contrib.auth.models import User
from django.db import models
from django.urls import path
from django_lab import client, create_tables


class Book(models.Model):
    title = models.CharField(max_length=200)
    is_available = models.BooleanField(default=True)

    def __str__(self):
        return self.title


@admin.register(Book)
class BookAdmin(admin.ModelAdmin):
    def has_delete_permission(self, request, obj=None):
        return False                     # удалять книги нельзя никому


create_tables(Book)
book = Book.objects.create(title="Солярис")
c = client([path("admin/", admin.site.urls)])
c.force_login(User.objects.create_superuser("admin", "admin@example.com", "admin-pass"))
print(c.get(f"/admin/lab/book/{book.pk}/delete/").status_code)
print("delete_selected" in c.get("/admin/lab/book/").content.decode())
```

Суперпользователь получил 403 на странице удаления, а «Удалить выбранные»
исчезло из действий.

```vs
python: |
  # static
  def has_delete_permission(self, request, obj=None):
      if obj is not None and not obj.is_available:
          return False
      return super().has_delete_permission(request, obj)
js: |
  // Своя проверка прав в обработчике
  app.delete("/admin/books/:id", requireStaff, async (req, res) => {
    const book = await prisma.book.findUnique({ where: { id: Number(req.params.id) } });
    if (!book.isAvailable) return res.status(403).end();
    // ...
  });
note: |
  В своём API проверку пишут в каждом обработчике. В админке — один метод:
  Django сам вызывает его для страницы удаления, для кнопки в форме и для
  действия «Удалить выбранные».
```

:::trap super() вместо True
Возвращайте `super().has_delete_permission(request, obj)` там, где ваше
правило не срабатывает, а не `True`. Иначе вы случайно разрешите удаление
сотрудникам, у которых нет права `delete_book`.
:::

## Частые ошибки
- **Права без `is_staff`.** Права на модели выданы, но войти в админку человек не может.
- **Всем `is_superuser`.** Удобно в первый день, опасно всегда: любая ошибка любого сотрудника — без ограничений.
- **Проверка прав на старом объекте пользователя.** Права кешируются; после выдачи перечитайте пользователя.
- **`return True` в `has_..._permission`.** Разрешает действие и тем, у кого нет права на модель. Где ваше правило молчит — `super()`.
- **Права только в админке.** Если те же данные меняет API или страница сайта, проверять права нужно и там: правила админки на них не действуют.

:::think Почему права выдают на модель целиком, а не на конкретные книги?
Права на модель покрывают большинство случаев и стоят дёшево: четыре строки на модель. Права на каждую книгу означали бы таблицу «пользователь — книга — действие» на миллионы строк и проверку при каждом показе. Для правил вроде «выданные книги не удалять» хватает методов `has_..._permission` с `obj`: правило написано один раз кодом и применяется ко всем объектам. А если права на отдельные объекты всё-таки нужны (документы отдела видят только сотрудники отдела), подключают отдельные пакеты или ограничивают выборку в `get_queryset`.
:::

```exercise
id: quiz-permissions
type: quiz
prompt: |
  В `BookAdmin` написано `def has_add_permission(self, request): return False`.
  Кто сможет добавить книгу через админку?
options:
  - Никто, включая суперпользователя
  - Только суперпользователь
  - Сотрудники с правом add_book
  - Все сотрудники с is_staff
answer: 0
explain: |
  Методы `has_..._permission` в `ModelAdmin` — последнее слово для админки:
  суперпользователь проходит проверку прав модели, но не этот метод. Кнопка
  «Добавить» пропадёт у всех. Создавать книги можно будет только из кода.
```

```exercise
id: protect-issued
type: code
title: Выданные книги не удалять
django: true
prompt: |
  Запретите в админке удалять **выданные** книги (`is_available=False`).
  Доступные книги удалять можно, как обычно. Для этого переопределите
  `has_delete_permission` в `BookAdmin`.
starter: |
  from django.contrib import admin
  from django.db import models
  from django_lab import create_tables


  class Book(models.Model):
      title = models.CharField(max_length=200)
      is_available = models.BooleanField(default=True)

      def __str__(self):
          return self.title


  @admin.register(Book)
  class BookAdmin(admin.ModelAdmin):
      list_display = ["title", "is_available"]


  create_tables(Book)
solution: |
  from django.contrib import admin
  from django.db import models
  from django_lab import create_tables


  class Book(models.Model):
      title = models.CharField(max_length=200)
      is_available = models.BooleanField(default=True)

      def __str__(self):
          return self.title


  @admin.register(Book)
  class BookAdmin(admin.ModelAdmin):
      list_display = ["title", "is_available"]

      def has_delete_permission(self, request, obj=None):
          if obj is not None and not obj.is_available:
              return False
          return super().has_delete_permission(request, obj)


  create_tables(Book)
check: |
  from django.contrib.auth.models import User
  from django.urls import path
  from django_lab import client
  free = Book.objects.create(title="Солярис")
  taken = Book.objects.create(title="Эдем", is_available=False)
  c = client([path("admin/", admin.site.urls)])
  c.force_login(User.objects.create_superuser("admin", "admin@example.com", "admin-pass"))
  status = c.get(f"/admin/lab/book/{taken.pk}/delete/").status_code
  assert status == 403, f"Страница удаления выданной книги: ожидали 403, получили {status}"
  c.post(f"/admin/lab/book/{taken.pk}/delete/", {"post": "yes"})
  assert Book.objects.filter(pk=taken.pk).exists(), "Выданная книга не должна удаляться."
  status = c.get(f"/admin/lab/book/{free.pk}/delete/").status_code
  assert status == 200, f"Страница удаления доступной книги: ожидали 200, получили {status}"
  response = c.post(f"/admin/lab/book/{free.pk}/delete/", {"post": "yes"})
  assert response.status_code == 302 and not Book.objects.filter(pk=free.pk).exists(), "Доступную книгу удалить должно быть можно."
hints:
  - "Метод получает `obj` — книгу, о которой спрашивают, или `None`, если вопрос про модель в целом."
  - "Если `obj` есть и он выдан — верните `False`, иначе — ответ родительского класса через `super()`."
  - "`if obj is not None and not obj.is_available: return False` / `return super().has_delete_permission(request, obj)`."
explain: |
  Django спрашивает `has_delete_permission` и с `obj` (страница удаления
  конкретной книги), и без него (можно ли удалять вообще — например, для
  действия «Удалить выбранные»). Правило срабатывает только для выданных
  книг, в остальных случаях решает обычная проверка прав.
```

```exercise
id: predict-perm-cache
type: predict
django: true
prompt: Что напечатает код?
code: |
  from django.contrib.auth.models import Permission, User
  from django.contrib.contenttypes.models import ContentType
  from django.db import models
  from django_lab import create_tables


  class Book(models.Model):
      title = models.CharField(max_length=200)


  create_tables(Book)
  book_type = ContentType.objects.get_for_model(Book)
  can_change = Permission.objects.create(
      codename="change_book", name="Can change book", content_type=book_type
  )

  anna = User.objects.create_user("anna", password="anna-pass", is_staff=True)
  print(anna.has_perm("lab.change_book"))
  anna.user_permissions.add(can_change)
  print(anna.has_perm("lab.change_book"))
  anna = User.objects.get(pk=anna.pk)
  print(anna.has_perm("lab.change_book"))
answer: |
  False
  False
  True
explain: |
  Первая проверка запомнила права Анны в объекте. После выдачи права тот же
  объект отвечает по запомненному — `False`. Перечитанный из базы
  пользователь знает о новом праве.
```

## Итог
- `is_staff` — вход, `is_superuser` — всё, права `add`/`change`/`delete`/`view` — по моделям; их создаёт `migrate`.
- Права удобно выдавать группам; админка прячет кнопки и действия, на которые нет права, и отвечает `403` на прямые запросы.
- Права пользователя кешируются в объекте: после выдачи перечитайте пользователя.
- `has_add/change/delete/view_permission` в `ModelAdmin` ужесточают правила для всех, даже для суперпользователя; `obj` — конкретный объект или `None`.
- Где ваше правило не срабатывает — возвращайте `super()`, а не `True`.

# Босс главы: админка «Библиотеки» {#boss}

Соберите полноценную админку: русские названия, список с колонками,
фильтрами и поиском, правку в списке, действие, inline и защиту от удаления.

Это та админка, которую библиотека получит в первый рабочий день. Прежде чем писать, представьте себе один день библиотекаря: найти книгу по автору, отметить выдачу, добавить автору новые поступления, случайно не удалить выданную книгу. Каждый пункт задачи — ответ на одну из этих ситуаций. И следите за запросами: колонка с числом книг не должна превращаться в N+1.

```exercise
id: boss-library-admin
type: code
title: Админка «Библиотеки»
boss: true
django: true
prompt: |
  Модели `Author` и `Book` уже есть. Сделайте админку:

  1. Русские названия: `Author` — «автор» / «авторы», `Book` — «книга» / «книги».
  2. `AuthorAdmin`: колонки `name` и `books_count` (заголовок «Книг», число
     книг автора); поиск по `name`; на странице автора — inline с его книгами
     (`TabularInline`, `extra = 0`).
  3. `BookAdmin`:
     - колонки `title`, `author`, `year`, `is_available`, `is_classic`;
       `is_classic` — значок «Классика»: год известен и меньше 1970;
     - фильтры по `is_available` и `author`, поиск по названию и имени автора,
       сортировка по названию;
     - `is_available` редактируется прямо в списке;
     - действие `mark_taken` «Отметить как выданные» с сообщением
       `Выдано книг: N`;
     - удалять книги нельзя никому.
starter: |
  from django.contrib import admin, messages
  from django.db import models
  from django.db.models import Count
  from django_lab import create_tables


  class Author(models.Model):
      name = models.CharField("имя", max_length=200)

      def __str__(self):
          return self.name


  class Book(models.Model):
      title = models.CharField("название", max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books", verbose_name="автор")
      year = models.PositiveIntegerField("год", null=True, blank=True)
      is_available = models.BooleanField("доступна", default=True)

      def __str__(self):
          return self.title


  create_tables(Author, Book)
solution: |
  from django.contrib import admin, messages
  from django.db import models
  from django.db.models import Count
  from django_lab import create_tables


  class Author(models.Model):
      name = models.CharField("имя", max_length=200)

      class Meta:
          verbose_name = "автор"
          verbose_name_plural = "авторы"

      def __str__(self):
          return self.name


  class Book(models.Model):
      title = models.CharField("название", max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books", verbose_name="автор")
      year = models.PositiveIntegerField("год", null=True, blank=True)
      is_available = models.BooleanField("доступна", default=True)

      class Meta:
          verbose_name = "книга"
          verbose_name_plural = "книги"

      def __str__(self):
          return self.title


  create_tables(Author, Book)


  class BookInline(admin.TabularInline):
      model = Book
      extra = 0
      fields = ["title", "year", "is_available"]


  @admin.register(Author)
  class AuthorAdmin(admin.ModelAdmin):
      list_display = ["name", "books_count"]
      search_fields = ["name"]
      inlines = [BookInline]

      def get_queryset(self, request):
          return super().get_queryset(request).annotate(n_books=Count("books"))

      @admin.display(description="Книг", ordering="n_books")
      def books_count(self, obj):
          return obj.n_books


  @admin.register(Book)
  class BookAdmin(admin.ModelAdmin):
      list_display = ["title", "author", "year", "is_available", "is_classic"]
      list_filter = ["is_available", "author"]
      search_fields = ["title", "author__name"]
      ordering = ["title"]
      list_editable = ["is_available"]
      list_select_related = ["author"]
      actions = ["mark_taken"]

      @admin.display(description="Классика", boolean=True)
      def is_classic(self, obj):
          return obj.year is not None and obj.year < 1970

      @admin.action(description="Отметить как выданные")
      def mark_taken(self, request, queryset):
          updated = queryset.update(is_available=False)
          self.message_user(request, f"Выдано книг: {updated}", messages.SUCCESS)

      def has_delete_permission(self, request, obj=None):
          return False
check: |
  import re
  from django.contrib.auth.models import User
  from django.urls import path
  from django_lab import client
  for model, single, plural in [(Author, "автор", "авторы"), (Book, "книга", "книги")]:
      got = (str(model._meta.verbose_name), str(model._meta.verbose_name_plural))
      assert got == (single, plural), f"{model.__name__}: ожидали «{single}» / «{plural}», получили {got}"
  for model in (Author, Book):
      assert admin.site.is_registered(model), f"{model.__name__} не зарегистрирован в админке."
      errors = admin.site._registry[model].check()
      assert errors == [], f"Проверка админки {model.__name__}: " + "; ".join(f"{e.id} {e.msg}" for e in errors)

  lem = Author.objects.create(name="Станислав Лем")
  herbert = Author.objects.create(name="Фрэнк Герберт")
  simmons = Author.objects.create(name="Дэн Симмонс")
  solaris = Book.objects.create(title="Солярис", author=lem, year=1961)
  eden = Book.objects.create(title="Эдем", author=lem, year=1959, is_available=False)
  dune = Book.objects.create(title="Дюна", author=herbert, year=1965)
  hyperion = Book.objects.create(title="Гиперион", author=simmons, year=1989)
  unknown = Book.objects.create(title="Рукопись", author=simmons)

  c = client([path("admin/", admin.site.urls)])
  User.objects.create_superuser("admin", "admin@example.com", "admin-pass")
  assert c.login(username="admin", password="admin-pass"), "Не удалось войти суперпользователем."

  index = c.get("/admin/").content.decode()
  assert "Книги" in index and "Авторы" in index, "На главной админки ожидали разделы «Книги» и «Авторы»."

  def titles(params=None):
      response = c.get("/admin/lab/book/", params or {})
      assert response.status_code == 200, f"Список книг {params}: ожидали 200, получили {response.status_code}"
      html = response.content.decode()
      return html, re.findall(r'<th class="field-title"><a [^>]*>(.*?)</a>', html)

  html, got = titles()
  columns = re.findall(r'<th scope="col" class="[^"]*column-(\w+)', html)
  assert columns == ["title", "author", "year", "is_available", "is_classic"], f"Колонки книг: получили {columns}"
  assert got == ["Гиперион", "Дюна", "Рукопись", "Солярис", "Эдем"], f"Книги должны идти по названию, получили {got}"
  assert ">Классика<" in html, "Заголовок колонки is_classic — «Классика»."
  classic = dict(re.findall(r'<th class="field-title"><a [^>]*>(.*?)</a></th>.*?<td class="field-is_classic"><img [^>]*alt="(\w+)"', html))
  expected = {"Гиперион": "False", "Дюна": "True", "Рукопись": "False", "Солярис": "True", "Эдем": "True"}
  assert classic == expected, f"Колонка «Классика» должна быть значком: ожидали {expected}, получили {classic}"
  assert 'name="form-0-is_available"' in html, "is_available должно редактироваться прямо в списке."
  assert "delete_selected" not in html, "Удалять книги нельзя: «Удалить выбранные» не должно быть в действиях."

  _, got = titles({"q": "Лем"})
  assert got == ["Солярис", "Эдем"], f"Поиск «Лем» по имени автора: получили {got}"
  _, got = titles({"q": "Дюн"})
  assert got == ["Дюна"], f"Поиск «Дюн» по названию: получили {got}"
  _, got = titles({"is_available__exact": "0"})
  assert got == ["Эдем"], f"Фильтр по доступности: ожидали ['Эдем'], получили {got}"
  _, got = titles({"author__id__exact": str(simmons.pk)})
  assert got == ["Гиперион", "Рукопись"], f"Фильтр по автору: получили {got}"

  response = c.post("/admin/lab/book/", {"action": "mark_taken", "_selected_action": [solaris.pk, dune.pk]}, follow=True)
  assert "Выдано книг: 2" in response.content.decode(), "После действия ожидали сообщение «Выдано книг: 2»."
  assert sorted(Book.objects.filter(is_available=True).values_list("title", flat=True)) == ["Гиперион", "Рукопись"], "Действие должно отметить выданными только выбранные книги."

  status = c.get(f"/admin/lab/book/{hyperion.pk}/delete/").status_code
  assert status == 403, f"Удаление книги: ожидали 403, получили {status}"

  html = c.get("/admin/lab/author/").content.decode()
  assert ">Книг<" in html, "У авторов должна быть колонка «Книг»."
  counts = dict(re.findall(r'<th class="field-name"><a [^>]*>(.*?)</a></th><td class="field-books_count">(.*?)</td>', html))
  assert counts == {"Станислав Лем": "2", "Фрэнк Герберт": "1", "Дэн Симмонс": "2"}, f"Число книг у авторов: получили {counts}"
  html = c.get("/admin/lab/author/", {"q": "Фрэнк"}).content.decode()
  found = re.findall(r'<th class="field-name"><a [^>]*>(.*?)</a>', html)
  assert found == ["Фрэнк Герберт"], f"Поиск авторов «Фрэнк»: получили {found}"
  html = c.get(f"/admin/lab/author/{lem.pk}/change/").content.decode()
  total = re.findall(r'name="books-TOTAL_FORMS" value="(\d+)"', html)
  assert total == ["2"], f"На странице Лема ожидали inline с 2 книгами без пустых строк, получили {total}"
hints:
  - "Начните с `Meta` у моделей и простых настроек: `list_display`, `list_filter`, `search_fields`, `ordering`, `list_editable`. Колонки-методы `books_count` и `is_classic` — с `@admin.display`, у `is_classic` ещё `boolean=True`."
  - "Действие — метод с `@admin.action(description=\"Отметить как выданные\")`, внутри `queryset.update(is_available=False)` и `self.message_user(...)`. Запрет удаления — `has_delete_permission`, который всегда возвращает `False`."
  - "Inline: `class BookInline(admin.TabularInline): model = Book; extra = 0`, в `AuthorAdmin` — `inlines = [BookInline]`. Число книг: `obj.books.count()` или `annotate(n_books=Count(\"books\"))` в `get_queryset`."
explain: |
  Каждая часть админки — отдельный атрибут или метод `ModelAdmin`: колонки,
  фильтры и поиск строят запрос к базе, методы с `@admin.display` добавляют
  вычисляемые колонки, `list_editable` — правку в списке, `@admin.action` —
  массовую операцию, а `has_delete_permission` закрывает удаление и на
  странице объекта, и в действиях. Inline собирает автора и его книги на
  одной странице. Всё это Django строит из моделей — без единой строки
  HTML и JavaScript.
```
