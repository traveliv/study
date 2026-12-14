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

# Что такое админка {#what-is-admin}

## Зачем это
Редакторам, поддержке и вам самим нужно смотреть и править данные. Писать
для этого отдельный интерфейс долго, а SQL в продакшене — опасно. Админка
решает это бесплатно.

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
Первого такого пользователя создают командой:

```bash
python manage.py createsuperuser
```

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

## Итог
- Админка — приложение `django.contrib.admin` по адресу `admin/`.
- Войти может пользователь с `is_staff`; первого создаёт `createsuperuser`.
- Это внутренний инструмент для сотрудников, а не интерфейс сайта.
- В тренажёре: `client([path("admin/", admin.site.urls)])` и `login` / `force_login`.

# Регистрация моделей и русские названия {#register}

## Зачем это
Модель появляется в админке только после регистрации. А чтобы сотрудники
видели «Книги» и «Название», а не `Books` и `title`, моделям дают
человеческие имена.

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

Название раздела на главной странице админки — это приложение. В тренажёре
он называется «Lab»; в проекте его задают в `apps.py`:
`verbose_name = "Библиотека"`.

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

## Итог
- `admin.site.register(Model)` — быстро; `@admin.register(Model)` + `ModelAdmin` — с настройками.
- Подписи — в модели: у поля первым аргументом, у модели в `Meta`.
- Объект в админке подписан своим `__str__`.
- Одну модель регистрируют один раз.

# Список: list_display, list_filter, search_fields {#changelist}

## Зачем это
Список объектов — главный экран админки. Нужные колонки, фильтры сбоку и
поиск превращают его из «все строки подряд» в рабочий инструмент.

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

Фильтры и поиск — это просто параметры адреса:
`/admin/lab/book/?q=Лем` — поиск, `?is_available__exact=0` — фильтр,
`?o=2` — сортировка по второй колонке.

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

## Итог
- `list_display` — колонки, первая — ссылка на объект.
- `list_filter` — фильтры сбоку, `search_fields` — поиск (`icontains`, через связи — `author__name`).
- `ordering` — порядок; фильтры и поиск живут в параметрах адреса.
- В тренажёре таблицу удобно разбирать по классам `field-…` и `column-…`.

# Колонки-методы и list_editable {#columns}

## Зачем это
Не всё, что хочется видеть в списке, хранится в поле: «сколько книг у
автора», «классика ли это». А некоторые поля удобно менять прямо в списке,
не открывая каждую запись.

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

## Итог
- Метод `ModelAdmin` в `list_display` — вычисляемая колонка; `@admin.display` задаёт заголовок, значок и сортировку.
- Запрос к базе в методе-колонке — N+1; считайте в `get_queryset` через `annotate`.
- `list_editable` — правка прямо в списке; поле должно быть в `list_display` и не первым.
- Ошибки настройки админки ловит `manage.py check`.

# Форма объекта: fieldsets, readonly и slug {#form}

## Зачем это
Форма редактирования — второй главный экран. Поля стоит сгруппировать,
служебные — защитить от правки, а рутинные — заполнять автоматически.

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

## Итог
- `fields` — состав и порядок формы, `fieldsets` — группы с заголовками.
- `readonly_fields` — показать без правки; сервер такие значения не принимает.
- `prepopulated_fields` — slug из названия, работает в браузере.
- Большие связи — `autocomplete_fields` или `raw_id_fields`, теги — `filter_horizontal`.

# Inlines: книги на странице автора {#inlines}

## Зачем это
Книги удобнее добавлять и править прямо на странице автора, а не бегать
между разделами. Для этого есть inlines — вложенные таблицы связанных
объектов.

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

## Итог
- Inline — таблица связанных объектов на странице родителя: `TabularInline` или `StackedInline`.
- `model`, `extra`, `fields`, `show_change_link` — главные настройки.
- Подключается через `inlines = [...]`; автор и книги сохраняются вместе.
- Внутри это formset с префиксом из `related_name`.

# Действия над выбранными объектами {#actions}

## Зачем это
Отметить двадцать книг выданными по одной — двадцать открытых форм.
Действие (action) делает это за раз: отметили галочками, выбрали
действие, нажали «Выполнить».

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

## Итог
- Действие — метод `(self, request, queryset)` с `@admin.action(description=...)`, имя — в `actions`.
- `message_user(request, text, level)` — сообщение над списком.
- Для браузера это POST со списком `_selected_action`.
- `queryset.update()` быстрый, но обходит `save()` и сигналы.

# Права: кто что может {#permissions}

## Зачем это
Не каждому сотруднику стоит удалять книги, а некоторые записи лучше не
удалять никому. Права админки позволяют это настроить.

## Как это устроено
Уровни доступа:

- `is_staff` — может войти в админку;
- `is_superuser` — может всё;
- **права на модели** — для каждой модели `migrate` создаёт четыре:
  `add_book`, `change_book`, `delete_book`, `view_book`. Их выдают
  пользователям или группам (группа «Библиотекари» с нужным набором прав).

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

## Итог
- `is_staff` — вход, `is_superuser` — всё, права `add`/`change`/`delete`/`view` — по моделям.
- `has_add/change/delete/view_permission` в `ModelAdmin` ужесточают правила для всех, даже для суперпользователя.
- `obj` в этих методах — конкретный объект или `None` для модели в целом.
- Где ваше правило не срабатывает — возвращайте `super()`, а не `True`.

# Босс главы: админка «Библиотеки» {#boss}

Соберите полноценную админку: русские названия, список с колонками,
фильтрами и поиском, правку в списке, действие, inline и защиту от удаления.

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
