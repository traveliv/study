---
id: users-security
number: 14
title: Пользователи и безопасность
summary: Вход по сессии, CSRF, хеши паролей, свой User, вход по коду из письма и права — и выдача книг только вошедшим читателям.
part: course
---

«Библиотека» умеет отдавать каталог. Теперь читатели будут входить в систему
и брать книги. В этой главе — всё, что для этого нужно, и почему именно так:
от cookie `sessionid` до хранения паролей.

Безопасность часто подают как список запретов: «не храните пароли», «включите CSRF». Запомнить такой список трудно, а применить к новой ситуации — ещё труднее. Поэтому в каждом уроке мы сначала посмотрим на атаку глазами злоумышленника: что он видит, что может отправить и где система ему верит. А потом — как Django закрывает именно эту дыру. Когда понятно, от чего защищает правило, его не нужно заучивать.

Код уроков работает на настоящем Django 6.1 в тренажёре. Одно отличие тренажёра от проекта сказано заранее: пароли там хешируются быстрым алгоритмом MD5. В уроке про пароли разобрано, почему так сделано и почему в проекте так нельзя. Где вывод взят из настоящего проекта, а не из тренажёра, это сказано рядом.

# Пользователи в Django {#auth-basics}

## Зачем это
Регистрация, вход, хранение паролей — задачи, которые есть почти в каждом
проекте. В Django для них уже есть готовое приложение `django.contrib.auth`.

Писать вход самому — это не одна функция, а десяток решений, и в каждом можно ошибиться: как хранить пароль, как сравнивать, что отвечать на неверный пароль, как помнить вошедшего между запросами, как его разлогинить, как отличить сотрудника от читателя. В `django.contrib.auth` все эти решения уже приняты, проверены годами и связаны между собой: админка из главы 12, сессии и права пользуются одной моделью пользователя.

## Пример руками: что хранится о читательнице
Заведём читательницу Анну с паролем `library-2026` и посмотрим, что окажется в строке таблицы `auth_user`:

| Поле | Значение | Зачем |
|---|---|---|
| `id` | 1 | номер, на него ссылаются выдачи и сессии |
| `username` | `anna` | имя для входа |
| `email` | `anna@example.com` | почта |
| `password` | `md5$JDNZ45...$5aaa3c...` | не пароль, а хеш |
| `is_active` | `True` | можно ли входить |
| `is_staff` | `False` | пускать ли в админку |
| `is_superuser` | `False` | все права сразу |
| `last_login` | пусто | заполнится при первом входе |
| `date_joined` | дата регистрации | когда завели |

Самая важная строка — `password`. Самого пароля `library-2026` в базе нет нигде. Есть строка, из которой его не восстановить, но по которой можно проверить, верный ли пароль ввели. Как это возможно, разберём в уроке про пароли. А пока запомним: «посмотреть пароль пользователя» нельзя даже администратору базы — и это хорошо.

## Как это устроено
`django.contrib.auth` даёт модель `User`, проверку пароля, вход и выход,
права и группы. Основные поля пользователя:

- `username`, `email`, `first_name`, `last_name`;
- `password` — не сам пароль, а его хеш (о нём — отдельный урок);
- `is_active` — можно ли входить; `is_staff` — пускать ли в админку;
  `is_superuser` — все права сразу;
- `date_joined`, `last_login`.

```python django
from django.contrib.auth import authenticate
from django.contrib.auth.models import AnonymousUser, User

anna = User.objects.create_user("anna", email="anna@example.com", password="library-2026")
print(anna.username, anna.is_active, anna.is_staff)
print(anna.password[:30], "...")

print(authenticate(username="anna", password="library-2026"))
print(authenticate(username="anna", password="неверный"))

anna.is_active = False
anna.save()
print(authenticate(username="anna", password="library-2026"))

guest = AnonymousUser()
print(guest.is_authenticated, anna.is_authenticated)
```

- `create_user(...)` создаёт пользователя и хеширует пароль.
- `authenticate(username=..., password=...)` возвращает пользователя или
  `None`: неверный пароль и заблокированный (`is_active=False`) пользователь
  выглядят одинаково.
- В каждом запросе есть `request.user`: либо `User`, либо `AnonymousUser`.
  Отличить их — `request.user.is_authenticated`.

`AnonymousUser` — не `None`, а объект-заглушка с теми же вопросами, что у пользователя: у него `is_authenticated` равно `False`, `id` — `None`, `username` — пустая строка, `is_staff` — `False`, а `has_perm(...)` всегда отвечает `False`. Благодаря этому код вроде `request.user.is_staff` не падает на анониме, а просто говорит «нет».

```vs
python: |
  # static
  user = authenticate(request, username=username, password=password)
  if user is None:
      return JsonResponse({"detail": "Неверное имя или пароль"}, status=400)
  login(request, user)
js: |
  // NextAuth / Auth.js: провайдер с логином и паролем
  Credentials({
    async authorize({ username, password }) {
      const user = await db.user.findUnique({ where: { username } });
      if (!user || !(await bcrypt.compare(password, user.passwordHash))) return null;
      return user;
    },
  });
note: |
  В мире Node вход обычно собирают из библиотек (Auth.js, Passport, Better Auth) и
  своей таблицы пользователей. В Django модель, хеширование, сессии и права уже
  есть и связаны между собой: админка, ORM и API пользуются одним и тем же User.
```

:::trap Ловушка: create вместо create_user
`User.objects.create(username="anna", password="123")` сохранит пароль как
есть, строкой `"123"`. Войти с ним не получится — Django ждёт в поле хеш, — а
сам пароль окажется в базе открытым текстом. Всегда `create_user` или
`set_password`.
:::

Проверим ловушку в тренажёре — чем именно плох `create`:

```python django
from django.contrib.auth import authenticate
from django.contrib.auth.models import User

boris = User.objects.create(username="boris", password="123")
print(repr(boris.password))
print(boris.check_password("123"))
print(authenticate(username="boris", password="123"))
```

В поле лежит открытая строка `'123'`, а проверка пароля отвечает `False`: Django ищет в поле хеш, не находит знакомого формата и честно говорит «не совпало». Войти Борис не сможет никогда, а его пароль виден любому, кто откроет таблицу.

## Где пользователь появляется в коде
Один и тот же `User` встречается во всём проекте, и полезно знать, откуда его брать в каждом месте:

| Где | Как получить | Кто его положил |
|---|---|---|
| обычный view | `request.user` | `AuthenticationMiddleware` по cookie сессии |
| адрес Ninja | `request.user` или `request.auth` | middleware или проверка `auth=` (глава 13) |
| шаблон | `{{ user }}` | контекстный процессор `auth` |
| админка | `request.user` в методах `ModelAdmin` | та же сессия |
| фоновая задача Celery | запроса нет: передают `user_id` и загружают заново | ваш код (глава 15) |
| модели | `ForeignKey` на пользователя, например `Loan.user` | ваш код |

Последние две строки важны. В фоновой задаче нет запроса, а значит, нет и `request.user`: туда передают номер пользователя и достают его из базы. А модели ссылаются на пользователя внешним ключом — и тут появляется вопрос, что делать, когда читатель уходит.

## Заблокировать, а не удалить
Удаление пользователя тянет за собой всё, что на него ссылается с `on_delete=CASCADE`: выдачи, отзывы, историю. Для библиотеки это потеря данных: кто брал книгу в прошлом году, уже не узнать. Поэтому вместо удаления обычно ставят `is_active = False`. Мы проверили, что это действует сразу: у заблокированного пользователя `authenticate` возвращает `None`, а его уже открытая сессия при следующем запросе превращается в анонимную (подробнее — в уроке про права). История при этом остаётся на месте, а разблокировка возвращает всё как было.

## Имя для входа различает регистр
Ещё одна особенность стандартного `User`: `username` сравнивается с учётом регистра. Мы проверили: для пользователя `anna` вызов `authenticate(username="Anna", password=...)` вернул `None`, а `User.objects.create_user("Anna", ...)` спокойно создал второго, отдельного пользователя. Для людей «Anna» и «anna» — одно имя, для базы — два разных.

Защищаются от этого при регистрации: приводят имя к одному виду и проверяют занятость без учёта регистра (`username__iexact`) — так и сделано в задаче «Регистрация читателя» ниже. С почтой та же история, и для неё в уроке про свой `User` есть решение на уровне базы.

## Проверка сложности пароля
`create_user` принимает любой пароль, даже `1`. Проверка сложности — отдельная функция `validate_password`, и вызывать её нужно самим: в форме регистрации или в адресе API. Список проверок задаёт настройка `AUTH_PASSWORD_VALIDATORS`; `startproject` кладёт туда четыре стандартные. В тренажёре этот список пуст, поэтому передадим проверки явно:

```python django
from django.contrib.auth.models import User
from django.contrib.auth.password_validation import (
    CommonPasswordValidator,
    MinimumLengthValidator,
    NumericPasswordValidator,
    UserAttributeSimilarityValidator,
    validate_password,
)
from django.core.exceptions import ValidationError

anna = User.objects.create_user("anna", email="anna@example.com")
validators = [UserAttributeSimilarityValidator(), MinimumLengthValidator(),
              CommonPasswordValidator(), NumericPasswordValidator()]
print(len(CommonPasswordValidator().passwords))
for password in ["12345", "qwertyuiop", "anna@example", "library-2026"]:
    try:
        validate_password(password, user=anna, password_validators=validators)
        print(password, "→ подходит")
    except ValidationError as error:
        print(password, "→", error.messages)
```

`12345` провалил сразу три проверки: короче восьми символов, слишком распространён и состоит из одних цифр. `qwertyuiop` длинный, но есть в списке частых паролей — в Django 6.1 в этом списке 19 640 строк. `anna@example` слишком похож на почту пользователя. А `library-2026` прошёл. Сообщения уже на русском — их можно сразу показать в форме.

## Как `authenticate` проверяет пароль
`authenticate` сам пароль не проверяет. Он обходит список бэкендов аутентификации из настройки `AUTHENTICATION_BACKENDS` и по очереди спрашивает каждый, знает ли он такого пользователя. По умолчанию бэкенд один — `ModelBackend`: он ищет пользователя по `username`, сверяет хеш пароля и смотрит на `is_active`. Первый бэкенд, вернувший пользователя, побеждает, и `authenticate` записывает его имя в `user.backend` — потом оно ляжет в сессию. Если не опознал никто, Django отправляет сигнал `user_login_failed` и возвращает `None`.

Бэкендов может быть несколько: вход по паролю, по коду из письма, через внешний сервис. Каждый — класс с методом `authenticate(request, **credentials)`, который возвращает пользователя или `None`. Подпишемся на сигнал неудачного входа:

```python django
from django.contrib.auth import authenticate
from django.contrib.auth.models import User
from django.contrib.auth.signals import user_login_failed

def on_failed(sender, credentials, request=None, **kwargs):
    print("Неудачный вход:", credentials)

user_login_failed.connect(on_failed)
User.objects.create_user("anna", password="library-2026")
print(authenticate(username="anna", password="угадываю"))
user_login_failed.disconnect(on_failed)

user = authenticate(username="anna", password="library-2026")
print(user.backend)
```

Пароль в сигнал не попал: Django заменил его звёздочками ещё до отправки. Так он не окажется в журналах, даже если обработчик пишет всё подряд. Такой обработчик — подходящее место для счётчика неудачных попыток. Сам Django число попыток входа не ограничивает: без счётчика (или готового пакета вроде django-axes) пароль можно перебирать сколько угодно.

И ещё одна тонкость — время ответа. Мы замерили `authenticate` в настоящем проекте, где пароли хешируются медленным PBKDF2:

| Имя | Пароль | Результат | Время |
|---|---|---|---|
| `anna` | верный | `anna` | 0.199 с |
| `anna` | неверный | `None` | 0.196 с |
| `nobody` (такого нет) | любой | `None` | 0.196 с |

Для несуществующего имени можно было бы ответить `None` сразу, без хеширования — в сотни раз быстрее. Но тогда по одному времени ответа было бы видно, какие имена существуют. Поэтому `ModelBackend` прогоняет медленный хеш и для несуществующего пользователя. В коде Django 6.1 эта проверка так и называется: `check_password_with_timing_attack_mitigation` — «проверка пароля со смягчением атаки по времени».

## Частые ошибки
- **`create` вместо `create_user`.** Пароль ложится открытым текстом, войти невозможно.
- **Регистр в имени и почте.** `anna` и `Anna` — два разных пользователя.
- **Нет `validate_password` при регистрации.** `create_user` примет пароль `1`.
- **Разные ответы на «нет пользователя» и «неверный пароль».** Так форма входа подсказывает, какие имена существуют. `authenticate` в обоих случаях возвращает `None` — и ответ должен быть одинаковым.

:::think Почему `authenticate` возвращает `None` и для неверного пароля, и для заблокированного пользователя?
Если бы ответы различались, форма входа стала бы инструментом разведки: подставляя пароли, злоумышленник узнал бы, какие учётные записи существуют, какие заблокированы и когда их разблокируют. Одинаковый `None` не даёт этой информации. Заблокированному читателю причину сообщают другим путём — письмом или в библиотеке, — а не через форму входа, которую видит кто угодно.
:::

```exercise
id: predict-create-user
type: predict
django: true
prompt: Что напечатает этот код?
code: |
  from django.contrib.auth import authenticate
  from django.contrib.auth.models import User

  User.objects.create(username="anna", password="library-2026")
  User.objects.create_user(username="boris", password="library-2026")

  print(authenticate(username="anna", password="library-2026"))
  print(authenticate(username="boris", password="library-2026"))
  print(User.objects.get(username="anna").password)
answer: |
  None
  boris
  library-2026
explain: |
  `create` записал пароль в базу как есть, поэтому проверка хеша не проходит и
  `authenticate` возвращает `None`. `create_user` сохранил хеш, и вход удался;
  пользователь печатается своим `username`.
```

```exercise
id: register
type: code
title: Регистрация читателя
django: true
prompt: |
  Напишите функцию `register(username, email, password)`, которая создаёт
  читателя и возвращает его:

  - у имени обрезаются пробелы по краям, email обрезается и переводится в
    нижний регистр;
  - пароль короче 8 символов — `ValueError("Пароль короче 8 символов")`;
  - имя уже занято (без учёта регистра: `username__iexact`) —
    `ValueError("Имя уже занято")`;
  - пароль должен храниться как хеш.
starter: |
  from django.contrib.auth.models import User

  def register(username, email, password):
      return User.objects.create(username=username, email=email, password=password)
solution: |
  from django.contrib.auth.models import User

  def register(username, email, password):
      username = username.strip()
      email = email.strip().lower()
      if len(password) < 8:
          raise ValueError("Пароль короче 8 символов")
      if User.objects.filter(username__iexact=username).exists():
          raise ValueError("Имя уже занято")
      return User.objects.create_user(username=username, email=email, password=password)
check: |
  from django.contrib.auth import authenticate

  User.objects.all().delete()
  user = register("  anna ", " Anna@Example.COM ", "library-2026")
  assert isinstance(user, User), f"register должна вернуть пользователя, вернула {user!r}"
  assert user.username == "anna", f"Имя должно быть 'anna', получили {user.username!r}"
  assert user.email == "anna@example.com", f"Email должен быть 'anna@example.com', получили {user.email!r}"
  assert user.password != "library-2026", "Пароль лежит в базе открытым текстом — нужен create_user"
  assert authenticate(username="anna", password="library-2026") == user, "С этим паролем должно получаться войти"

  def must_fail(args, text):
      try:
          register(*args)
      except ValueError as e:
          assert str(e) == text, f"Ожидали ValueError({text!r}), получили ValueError({str(e)!r})"
      else:
          raise AssertionError(f"register{args} должна бросить ValueError({text!r})")

  must_fail(("boris", "b@example.com", "short"), "Пароль короче 8 символов")
  must_fail(("ANNA", "a2@example.com", "library-2026"), "Имя уже занято")
  assert User.objects.count() == 1, f"После ошибок в базе должен остаться 1 пользователь, а их {User.objects.count()}"
hints:
  - Сначала почистите данные, потом проверки, и только в конце создание.
  - "Проверка имени — `User.objects.filter(username__iexact=username).exists()`, создание — `User.objects.create_user(...)`."
  - "`if len(password) < 8: raise ValueError(\"Пароль короче 8 символов\")`, затем проверка имени, затем `return User.objects.create_user(username=username, email=email, password=password)`."
explain: |
  `create_user` хеширует пароль, поэтому `authenticate` потом сможет его
  проверить. Проверки идут до записи в базу: при ошибке ничего не создаётся.
```

```exercise
id: predict-anon
type: predict
django: true
prompt: Что напечатает этот код?
code: |
  from django.contrib.auth.models import AnonymousUser, User

  guest = AnonymousUser()
  anna = User.objects.create_user("anna", password="library-2026")
  print(guest.is_authenticated, anna.is_authenticated)
  print(repr(guest.username), guest.id, guest.is_staff)
answer: |
  False True
  '' None False
explain: |
  `AnonymousUser` — заглушка для того, кто не вошёл: на вопрос «вошёл ли»
  отвечает `False`, имя у неё пустое, номера нет, сотрудником она не
  считается. Любой созданный `User` — настоящий пользователь, и
  `is_authenticated` у него всегда `True`.
```

## Итог
- `django.contrib.auth` — готовые пользователи, пароли, вход и права.
- `create_user` хеширует пароль; `create` с паролем — ошибка.
- `authenticate` возвращает пользователя или `None`, не объясняя причину.
- `request.user.is_authenticated` отличает вошедшего от `AnonymousUser`.
- `username` различает регистр; сложность пароля проверяет `validate_password`, а не `create_user`.

# Вход по сессии {#sessions}

## Зачем это
HTTP не помнит прошлых запросов. Чтобы после входа сервер узнавал читателя
в каждом следующем запросе, нужна сессия.

Каждый запрос к серверу приходит как будто от незнакомца: в нём есть адрес, заголовки, тело — и ничего о том, что этот же браузер минуту назад правильно ввёл пароль. Спрашивать пароль на каждой странице нельзя. Значит, после входа браузеру нужно выдать что-то вроде номерка в гардеробе: показал номерок — получил своё пальто. Сессия и есть такой номерок.

## Пример руками: номерок в гардеробе
Проследим вход читательницы по шагам:

| Шаг | Браузер | Сервер |
|---|---|---|
| 1 | отправляет имя и пароль | проверяет пароль через `authenticate` |
| 2 | — | заводит запись в таблице `django_session`: ключ `k3j2…`, в ней «пользователь 1» |
| 3 | получает `Set-Cookie: sessionid=k3j2…` | — |
| 4 | открывает «Мои книги», сам прикладывает `Cookie: sessionid=k3j2…` | находит запись по ключу, узнаёт пользователя 1 |
| 5 | нажимает «Выйти» | удаляет запись `k3j2…` |
| 6 | снова прикладывает старый `sessionid` | записи нет — это аноним |

В cookie лежит только случайный ключ, «номерок». Ни имени, ни прав, ни пароля в нём нет: всё это хранится на сервере. Поэтому подделать сессию, просто дописав в cookie «я администратор», невозможно — сервер ищет запись по ключу, а такой записи у него нет.

## Как это устроено
`login(request, user)` делает три вещи:

1. создаёт **сессию** — запись на сервере (по умолчанию строка в таблице
   `django_session`) с id пользователя;
2. отправляет браузеру cookie `sessionid` со случайным ключом этой записи;
3. меняет ключ, если сессия уже была, — чтобы чужой заранее подсунутый
   ключ не стал вашим (атака session fixation).

Дальше браузер сам прикладывает cookie к каждому запросу, а
`AuthenticationMiddleware` по ключу находит сессию и кладёт пользователя в
`request.user`. `logout(request)` удаляет сессию.

```python django
import json
from django.contrib.auth import authenticate, login, logout
from django.contrib.auth.models import User
from django.contrib.sessions.models import Session
from django.http import JsonResponse
from django.urls import path
from django.views.decorators.http import require_POST
from django_lab import client

User.objects.create_user("anna", password="library-2026")

@require_POST
def login_view(request):
    data = json.loads(request.body)
    user = authenticate(request, username=data["username"], password=data["password"])
    if user is None:
        return JsonResponse({"detail": "Неверное имя или пароль"}, status=400)
    login(request, user)
    return JsonResponse({"username": user.username})

def me_view(request):
    if not request.user.is_authenticated:
        return JsonResponse({"detail": "Нужно войти"}, status=401)
    return JsonResponse({"username": request.user.username})

c = client([path("login/", login_view), path("me/", me_view)])
print(c.get("/me/").status_code)
c.post("/login/", {"username": "anna", "password": "library-2026"}, content_type="application/json")

cookie = c.cookies["sessionid"]
print("sessionid:", cookie.value)
print("httponly:", cookie["httponly"], "samesite:", cookie["samesite"], "max-age:", cookie["max-age"])

session = Session.objects.get(session_key=cookie.value)
print("В базе:", session.get_decoded())
print(c.get("/me/").json())
```

В cookie нет ни имени, ни id — только случайный ключ. Всё остальное лежит на
сервере. Cookie по умолчанию живёт две недели (`SESSION_COOKIE_AGE`), помечена
`HttpOnly` (JavaScript её не прочитает) и `SameSite=Lax`.

В записи сессии три служебных ключа. `_auth_user_id` — номер пользователя (строкой). `_auth_user_backend` — каким способом он вошёл. `_auth_user_hash` — отпечаток хеша пароля: если пароль сменят, отпечаток перестанет совпадать, и эта сессия станет недействительной (проверим в уроке про пароли). Атрибуты cookie подробно разобраны в главе «HTTP» курса «Сети».

Где хранить сессии, решает `SESSION_ENGINE`: в базе (по умолчанию), в
кэше вроде Redis (быстрее) или в подписанной cookie (без сервера, но тогда
сессию нельзя отозвать).

```walk
- code: c.post("/login/", {...})
  note: Браузер отправляет имя и пароль один раз.
- code: login(request, user)
  note: Django создаёт строку в django_session и отвечает заголовком Set-Cookie с sessionid.
- code: c.get("/me/")
  note: Браузер сам прикладывает Cookie с sessionid к следующему запросу.
- code: request.user
  note: Middleware нашёл сессию по ключу, достал _auth_user_id и загрузил пользователя.
```

## Что видит браузер
Вот настоящий заголовок, которым тренажёр ответил на вход (значение ключа у вас будет другим — он случайный):

```text
Set-Cookie: sessionid=v65g3xta0yp6xc64wiooczdwy1675u7t; expires=Tue, 29 Dec 2026 19:24:54 GMT; HttpOnly; Max-Age=1209600; Path=/; SameSite=Lax
```

`Max-Age=1209600` — это 14 × 24 × 60 × 60 секунд, те самые две недели. `expires` — та же дата, записанная для старых браузеров. `Path=/` — cookie уходит на все адреса сайта. Атрибута `Secure` здесь нет: тренажёр и `runserver` работают по HTTP. На сервере с HTTPS включают `SESSION_COOKIE_SECURE = True`, и cookie перестаёт уходить по незащищённому HTTP, где её мог бы подсмотреть кто-то в той же сети Wi-Fi. Об этой настройке напоминает `check --deploy` предупреждением `security.W012` (глава «Django: старт»).

## Сессия бывает и у анонима
Сессия — это не только про вход. В неё можно положить что угодно и до входа: корзину, последние просмотренные книги, выбранный язык. Посмотрим, что случится с такой сессией при входе:

```python django
import json
from django.contrib.auth import authenticate, login
from django.contrib.auth.models import User
from django.contrib.sessions.models import Session
from django.http import JsonResponse
from django.urls import path
from django.views.decorators.http import require_POST
from django_lab import client

User.objects.create_user("anna", password="library-2026")

def cart_view(request):
    request.session["cart"] = [5, 7]
    return JsonResponse({"cart": request.session["cart"]})

@require_POST
def login_view(request):
    data = json.loads(request.body)
    user = authenticate(request, username=data["username"], password=data["password"])
    login(request, user)
    return JsonResponse({"username": user.username})

c = client([path("cart/", cart_view), path("login/", login_view)])
c.get("/cart/")
before = c.cookies["sessionid"].value
print("До входа:", Session.objects.get(session_key=before).get_decoded())

c.post("/login/", {"username": "anna", "password": "library-2026"}, content_type="application/json")
after = c.cookies["sessionid"].value
print("Ключ сменился:", before != after)
print("Старый ключ в базе:", Session.objects.filter(session_key=before).exists())
print("Корзина:", Session.objects.get(session_key=after).get_decoded()["cart"])
```

Корзина пережила вход, а ключ — нет: старый удалён, выдан новый. Это защита от фиксации сессии. Представьте: злоумышленник заходит на сайт, получает анонимный ключ и как-то подсовывает его читательнице (например, через ссылку на поддомене). Если бы после входа ключ остался прежним, злоумышленник со своим экземпляром ключа оказался бы внутри её учётной записи. Смена ключа при входе делает его экземпляр бесполезным.

## Сколько стоит сессия
Каждый запрос вошедшего пользователя — это работа для базы. Посчитаем:

```python django
from django.contrib.auth.models import User
from django.http import JsonResponse
from django.urls import path
from django_lab import client, count_queries

def ping(request):
    return JsonResponse({"ok": True})

def me_view(request):
    return JsonResponse({"username": request.user.username})

c = client([path("ping/", ping), path("me/", me_view)])
c.force_login(User.objects.create_user("anna"))
with count_queries() as q:
    c.get("/ping/")
print("ping:", q.count)
with count_queries() as q:
    c.get("/me/")
print("me:", q.count)
for sql in q.queries:
    print(sql[:70], "...")
```

Адрес `/ping/` не трогает ни `request.user`, ни сессию — и база не получила ни одного запроса, хотя cookie пришла. `request.user` ленивый: middleware кладёт в запрос обещание «загружу, если спросят». Адрес `/me/` спросил — и случилось два запроса: найти сессию по ключу в `django_session` и загрузить пользователя из `auth_user`. На каждый запрос каждого вошедшего читателя, который обращается к пользователю. Для «Библиотеки» это незаметно, а под большой нагрузкой сессии переносят в кэш: `SESSION_ENGINE = "django.contrib.sessions.backends.cached_db"` читает их из Redis и лишь при промахе идёт в базу. `force_login(user)` здесь — вход в тестовом клиенте без пароля, удобен в тестах.

Ещё одна деталь хозяйства: истёкшие сессии сами из таблицы не исчезают. Django просто перестаёт их принимать, а строки остаются. Чистит их команда `python manage.py clearsessions`, которую в проекте запускают по расписанию (о расписаниях — в главе про Celery).

## Что внутри записи и сколько она живёт
Данные сессии лежат в столбце `session_data` не открытым JSON. Мы заглянули в базу: строка начинается с `.eJxV…` и состоит из трёх частей через двоеточие — сжатые данные, время и подпись секретным ключом проекта. Подпись — та же, что в `Signer` из главы «Django: старт». Если поправить строку в базе руками, подпись перестанет сходиться: мы испортили три последних символа, Django записал в журнал `Session data corrupted` и обслужил запрос как анонимный.

Две недели `SESSION_COOKIE_AGE` отсчитываются не от последнего визита, а от последнего изменения сессии. Мы проверили: обычный запрос срок не продлил, а с настройкой `SESSION_SAVE_EVERY_REQUEST = True` продлил. Без неё читательница, которая заходит каждый день, всё равно вылетит через две недели после входа. С ней — только после двух недель отсутствия, но зато каждый запрос записывает сессию в базу.

Галочку «Запомнить меня» делают через `request.session.set_expiry(0)` для тех, кто её не поставил. Тогда cookie приходит без `Max-Age` и `Expires` — это cookie браузерной сессии, она исчезает при закрытии браузера. Мы проверили: без галочки у cookie `sessionid` оба атрибута пустые, а с галочкой — обычные две недели.

## Выход
`logout(request)` удаляет запись сессии и отвечает браузеру командой стереть cookie. Мы проверили: после выхода cookie `sessionid` пришла с пустым значением и `Max-Age=0`, записей в `django_session` не осталось. А если кто-то успел скопировать старый ключ и пришёл с ним, он получил 401: номерка больше нет в гардеробе.

## Несколько устройств — несколько сессий
Читательница вошла с телефона и с ноутбука — это две независимые записи в `django_session` с разными ключами. Выход на телефоне удаляет только запись телефона; ноутбук остаётся внутри. Обычно так и нужно, но иногда требуется «выйти на всех устройствах»: например, если телефон потерян.

Здесь у стандартной таблицы сессий есть неудобство: в ней нет столбца «пользователь». Номер пользователя спрятан внутри подписанных данных, поэтому найти все сессии Анны можно, только раскодировав каждую запись. На маленьком сайте это работает, и в задаче следующего урока вы так и сделаете. На большом заводят отдельную таблицу «пользователь — ключ сессии» и заполняют её в обработчике сигнала `user_logged_in`.

```vs
python: |
  # static
  login(request, user)      # сессия + cookie sessionid
  request.user              # в любом следующем запросе
  logout(request)           # сессия удалена
js: |
  // express-session
  app.use(session({ secret: process.env.SECRET, cookie: { httpOnly: true, sameSite: "lax" } }));

  req.session.userId = user.id;   // вход
  req.session.userId;             // в следующих запросах
  req.session.destroy(() => {});  // выход
note: |
  express-session устроен так же: ключ в cookie, данные на сервере. Разница в
  том, что в Django это включено с первого дня, а request.user — уже
  загруженный пользователь, а не id, который надо искать самому.
```

## Частые ошибки
- **Свой вход «по cookie с id пользователя».** `userId=1` в cookie подделывается в DevTools за секунду. В cookie — только случайный ключ.
- **Выход через GET.** Ссылка «Выйти» на GET разлогинит пользователя с чужой страницы или при предзагрузке. Выход — POST.
- **Забыли `clearsessions`.** Таблица сессий растёт годами.
- **Сессия в подписанной cookie, когда нужен отзыв.** `signed_cookies` нельзя отозвать с сервера: удалять нечего.

:::think Почему в cookie кладут случайный ключ, а не просто номер пользователя?
Номер пользователя угадывается: если у Анны 1, у Бориса скорее всего 2. Подставив в cookie `2`, любой стал бы Борисом. Случайный ключ из 32 символов угадать нельзя, а сервер принимает только те ключи, которые сам выдал и ещё не удалил. Поэтому сервер может в любой момент «отозвать номерок» — удалить запись, — и все копии ключа сразу станут бесполезными.
:::

```exercise
id: quiz-sessionid
type: quiz
prompt: Что лежит в cookie `sessionid` после входа?
options:
  - "id и имя пользователя, подписанные секретным ключом"
  - "Случайный ключ записи; данные сессии хранятся на сервере"
  - "JWT-токен с данными пользователя"
  - "Хеш пароля пользователя"
answer: 1
explain: |
  В cookie только ключ. Данные сессии (`_auth_user_id` и прочее) — на сервере,
  поэтому их нельзя подделать в браузере, а сессию можно удалить в любой момент.
```

```exercise
id: login-logout
type: code
title: Вход и выход
django: true
prompt: |
  Допишите три view и не меняйте `urlpatterns`:

  - `login_view` — только POST (`@require_POST`), JSON `{"username", "password"}`;
    неверные данные — 400 и `{"detail": "Неверное имя или пароль"}`, иначе
    вход и `{"username": ...}`;
  - `me_view` — 401 и `{"detail": "Нужно войти"}` для анонима, иначе
    `{"username": ...}`;
  - `logout_view` — только POST, выход и `{"ok": true}`.
starter: |
  import json
  from django.contrib.auth import authenticate, login, logout
  from django.http import JsonResponse
  from django.urls import path
  from django.views.decorators.http import require_POST

  def login_view(request):
      data = json.loads(request.body)
      ...

  def me_view(request):
      ...

  def logout_view(request):
      ...

  urlpatterns = [
      path("login/", login_view),
      path("me/", me_view),
      path("logout/", logout_view),
  ]
solution: |
  import json
  from django.contrib.auth import authenticate, login, logout
  from django.http import JsonResponse
  from django.urls import path
  from django.views.decorators.http import require_POST

  @require_POST
  def login_view(request):
      data = json.loads(request.body)
      user = authenticate(request, username=data.get("username"), password=data.get("password"))
      if user is None:
          return JsonResponse({"detail": "Неверное имя или пароль"}, status=400)
      login(request, user)
      return JsonResponse({"username": user.username})

  def me_view(request):
      if not request.user.is_authenticated:
          return JsonResponse({"detail": "Нужно войти"}, status=401)
      return JsonResponse({"username": request.user.username})

  @require_POST
  def logout_view(request):
      logout(request)
      return JsonResponse({"ok": True})

  urlpatterns = [
      path("login/", login_view),
      path("me/", me_view),
      path("logout/", logout_view),
  ]
check: |
  from django.contrib.auth.models import User
  from django.contrib.sessions.models import Session
  from django_lab import client

  User.objects.all().delete()
  User.objects.create_user("anna", password="library-2026")
  c = client(urlpatterns)

  def login_as(password):
      return c.post("/login/", {"username": "anna", "password": password}, content_type="application/json")

  r = c.get("/me/")
  assert r.status_code == 401, f"Аноним на /me/: ожидали 401, получили {r.status_code}"
  assert r.json() == {"detail": "Нужно войти"}, f"Ожидали {{'detail': 'Нужно войти'}}, получили {r.json()!r}"
  assert c.get("/login/").status_code == 405, "GET на /login/ должен давать 405: вход — только POST"
  r = login_as("неверный")
  assert r.status_code == 400, f"Неверный пароль: ожидали 400, получили {r.status_code}"
  assert r.json() == {"detail": "Неверное имя или пароль"}, f"Получили {r.json()!r}"
  assert "sessionid" not in c.cookies, "После неудачного входа cookie sessionid появиться не должна"
  r = login_as("library-2026")
  assert r.status_code == 200 and r.json() == {"username": "anna"}, f"Верный пароль: получили {r.status_code} {r.json()!r}"
  assert "sessionid" in c.cookies, "После входа браузер должен получить cookie sessionid — вызвали login(request, user)?"
  assert c.get("/me/").json() == {"username": "anna"}, "После входа /me/ должен вернуть {'username': 'anna'}"
  assert Session.objects.count() == 1, f"В базе должна быть одна сессия, а их {Session.objects.count()}"
  assert c.get("/logout/").status_code == 405, "GET на /logout/ должен давать 405: выход меняет состояние, только POST"
  r = c.post("/logout/")
  assert r.status_code == 200 and r.json() == {"ok": True}, f"Выход: получили {r.status_code}"
  assert c.get("/me/").status_code == 401, "После выхода /me/ снова должен отвечать 401"
  assert Session.objects.count() == 0, "logout должен удалить сессию из базы"
hints:
  - "Нужны `authenticate`, `login`, `logout` и проверка `request.user.is_authenticated`. Над входом и выходом — `@require_POST`."
  - "В `login_view`: `user = authenticate(request, username=data.get(\"username\"), password=data.get(\"password\"))`; если `None` — `JsonResponse(..., status=400)`."
  - "После проверки — `login(request, user)` и `return JsonResponse({\"username\": user.username})`. В `logout_view` — `logout(request)` и `JsonResponse({\"ok\": True})`."
explain: |
  `login` создаёт сессию и ставит cookie, а дальше `request.user` работает сам.
  Выход — тоже изменение состояния, поэтому он, как и вход, принимает только
  POST (почему это важно — в уроке про CSRF).
```

```exercise
id: quiz-session-rotate
type: quiz
prompt: |
  У анонимного посетителя есть сессия с корзиной. Он входит через
  `login(request, user)`. Что происходит с ключом сессии?
options:
  - "Остаётся прежним, в сессию добавляется пользователь"
  - "Меняется на новый, корзина сохраняется"
  - "Удаляется вместе с корзиной, сессия создаётся с нуля"
  - "Ключом становится номер пользователя"
answer: 1
explain: |
  `login` выдаёт новый ключ и удаляет старый, но данные сессии переносит.
  Смена ключа защищает от фиксации сессии: заранее подсунутый ключ после
  входа ничего не стоит.
```

## Итог
- `login(request, user)` — запись сессии на сервере и cookie `sessionid` с ключом.
- Cookie `HttpOnly`, `SameSite=Lax`, живёт две недели; JS её не видит.
- Middleware по cookie находит сессию и заполняет `request.user`: два запроса к базе.
- При входе ключ меняется, данные сессии сохраняются.
- `logout(request)` удаляет сессию; где их хранить — решает `SESSION_ENGINE`; старые чистит `clearsessions`.

# Сессия против JWT в localStorage {#session-vs-jwt}

## Зачем это
Во фронтенд-мире частый вариант входа — JWT в `localStorage`. Полезно
понимать, чем он отличается от сессии Django и почему для веб-приложения
сессия в cookie обычно надёжнее.

Споры «сессии или JWT» часто ведут лозунгами: «JWT — современно», «сессии не масштабируются». Разберёмся без лозунгов: соберём JWT своими руками из стандартной библиотеки Python, посмотрим, что в нём видно постороннему, что можно подделать и что нельзя, — и сравним с сессией по конкретным вопросам: кто что хранит, что крадёт вредный скрипт и как выгнать пользователя, если украли.

## Пример руками: собираем JWT сами
JWT — это три куска текста через точку: заголовок, данные и подпись. Первые два — JSON, закодированный в base64url (это base64, в котором `+` и `/` заменены на `-` и `_`, чтобы строка жила в адресах без процентов). Подпись — HMAC от первых двух кусков с секретным ключом сервера:

```python
import base64
import hashlib
import hmac
import json

def b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()

def unb64(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))

SECRET = b"server-secret"

def make_jwt(payload):
    header = b64(json.dumps({"alg": "HS256", "typ": "JWT"}).encode())
    body = b64(json.dumps(payload).encode())
    signature = hmac.new(SECRET, f"{header}.{body}".encode(), hashlib.sha256).digest()
    return f"{header}.{body}.{b64(signature)}"

def check_jwt(token):
    header, body, signature = token.split(".")
    expected = hmac.new(SECRET, f"{header}.{body}".encode(), hashlib.sha256).digest()
    if not hmac.compare_digest(unb64(signature), expected):
        return None
    return json.loads(unb64(body))

token = make_jwt({"user_id": 1, "is_staff": False, "exp": 1798761600})
print(token)
print("Читает кто угодно:", json.loads(unb64(token.split(".")[1])))
print("Сервер проверил:", check_jwt(token))

header, body, signature = token.split(".")
forged = b64(json.dumps({"user_id": 1, "is_staff": True, "exp": 1798761600}).encode())
print("Подделка:", check_jwt(f"{header}.{forged}.{signature}"))
```

Три вывода из этого опыта:

| Вопрос | Ответ | Почему |
|---|---|---|
| Можно ли прочитать данные без ключа? | да | base64 — это кодировка, а не шифрование |
| Можно ли поменять данные? | нет | подпись перестанет сходиться, `check_jwt` вернёт `None` |
| Нужно ли серверу что-то хранить? | только ключ | всё остальное — в самом токене |

Поле `exp` — время истечения в секундах Unix: 1798761600 — это 1 января 2027 года. Проверка срока — часть проверки токена; в нашем учебном `check_jwt` её нет, а настоящие библиотеки (PyJWT в Python, jose в JavaScript) проверяют `exp` сами. Главное следствие первой строки таблицы: в JWT нельзя класть ничего секретного. Любой, у кого есть токен, прочитает его содержимое.

## Как это устроено
**JWT** (JSON Web Token) — подписанная строка с данными пользователя. Сервер
ничего не хранит: проверяет подпись и верит содержимому до истечения срока.
Фронтенд кладёт токен в `localStorage` и отправляет заголовком
`Authorization: Bearer ...`.

| | Сессия в cookie HttpOnly | JWT в localStorage |
|---|---|---|
| Где состояние | на сервере (база, Redis) | в самом токене |
| Видит ли JavaScript | нет | да |
| Что крадёт XSS | cookie прочитать нельзя | токен целиком |
| Отозвать сразу | удалить сессию | нельзя до истечения срока |
| Нужна защита от CSRF | да (SameSite + токен) | нет |
| Мобильное приложение | неудобно | удобно |

**XSS** (cross-site scripting) — чужой JavaScript, выполнившийся на вашей
странице: через уязвимость в шаблоне, в библиотеке из npm, в
`dangerouslySetInnerHTML`. Из `localStorage` такой скрипт заберёт токен, и
злоумышленник будет пользоваться им со своего компьютера, пока токен жив.
Cookie с `HttpOnly` скрипт прочитать не может: украсть сессию нельзя, можно
только действовать от имени пользователя, пока открыта вкладка.

Разница между «украсть» и «действовать, пока открыта вкладка» огромна. Украденный токен работает на компьютере злоумышленника неделями, и владелец об этом не узнает. Действия через открытую вкладку прекращаются, как только её закрыли, а уязвимость, через которую они шли, можно найти и закрыть.

## Отзыв: выгнать за секунду
Отзыв сессии — это просто удаление записи:

```python django
from django.contrib.auth.models import User
from django.contrib.sessions.models import Session
from django.http import JsonResponse
from django.urls import path
from django_lab import client

def me_view(request):
    if not request.user.is_authenticated:
        return JsonResponse({"detail": "Нужно войти"}, status=401)
    return JsonResponse({"username": request.user.username})

anna = User.objects.create_user("anna", password="library-2026")
laptop = client([path("me/", me_view)])
laptop.force_login(anna)
print("До:", laptop.get("/me/").status_code)

Session.objects.all().delete()  # например, «выйти на всех устройствах»
print("После:", laptop.get("/me/").status_code)
```

`force_login(user)` — вход в тестовом клиенте без пароля, удобен в тестах.

С JWT так не получится: сервер не хранит выданные токены, значит, и удалить нечего. Пока не наступит `exp`, украденный токен действует. Поэтому реальные системы на JWT устроены сложнее, чем обещает лозунг «серверу ничего не нужно хранить». Обычно выдают два токена: короткий access-токен на 5–15 минут и долгий refresh-токен, которым получают новый access. Refresh-токен хранят на сервере, чтобы его можно было отозвать, и часто кладут в cookie с `HttpOnly`. Получается та же сессия, только с дополнительными деталями, которые нужно написать и не ошибиться.

## Подписанный токен, который всё-таки можно отозвать
Идея «подписанная строка без хранилища» в Django тоже есть, и в одном месте она решена изящно — в ссылке для сброса пароля. Токен в такой ссылке нигде не хранится, но перестаёт работать, как только пароль сменили:

```python django
from django.contrib.auth.models import User
from django.contrib.auth.tokens import default_token_generator

anna = User.objects.create_user("anna", password="library-2026")
token = default_token_generator.make_token(anna)
print(len(token), "-" in token)
print("До смены пароля:", default_token_generator.check_token(anna, token))

anna.set_password("new-library-2027")
anna.save()
print("После смены:", default_token_generator.check_token(anna, token))
```

Секрет в том, что подписывается не только номер пользователя и время, но и состояние, которое меняется: хеш пароля, время последнего входа и почта. Сменили пароль — изменился хеш — подпись старой ссылки больше не сходится. Сервер ничего не удалял, а ссылка умерла. Срок жизни такой ссылки задаёт `PASSWORD_RESET_TIMEOUT`, по умолчанию три дня. Это хороший образец: если нужен токен без хранилища, сделайте так, чтобы он зависел от того, что меняется при отзыве.

## Где хранить токен, если без него никак
Бывает, что токен действительно нужен: мобильное приложение, сервис партнёра, отдельный клиент на другом сайте. Тогда:

- в мобильном приложении — в защищённом хранилище системы (Keychain в iOS, Keystore в Android), а не в обычных настройках;
- в браузерном приложении — access-токен держат в памяти (в переменной), а refresh-токен — в cookie с `HttpOnly`, чтобы скрипт его не прочитал;
- срок жизни делают коротким, а отзыв — возможным.

Для обычного сайта, где фронтенд и бэкенд — ваши и живут под одним адресом, всё это лишнее: сессия Django закрывает задачу целиком.

## Фронтенд на другом адресе
Если фронтенд на Next живёт на другом адресе, cookie тоже работают: либо
Next проксирует `/api/*` на Django (`rewrites` в `next.config`), и для
браузера всё на одном домене, либо API на соседнем поддомене
(`api.example.com`), а `fetch` идёт с `credentials: "include"` и настроенным
CORS (`django-cors-headers`, `CORS_ALLOW_CREDENTIALS = True`).

Тут помогает различать два слова. **Origin** — схема, домен и порт целиком: `https://example.com` и `https://api.example.com` — разные origin, и для них нужен CORS. **Site** — домен верхнего уровня с одним уровнем ниже: оба этих адреса — один site `example.com`. `SameSite=Lax` смотрит именно на site, поэтому cookie между `example.com` и `api.example.com` уходит. А вот фронтенд на `library.vercel.app` и API на `api.example.ru` — разные site. Тогда cookie нужен атрибут `SameSite=None; Secure`, а Safari и Firefox по умолчанию блокируют или изолируют такие сторонние cookie. Самый надёжный путь — один адрес для всего через прокси: `rewrites` в Next или nginx перед обоими. Подробнее о CORS и cookie — в главе «HTTP» курса «Сети».

```vs
python: |
  # static
  # Django: браузер сам отправит cookie sessionid
  # (на фронтенде: fetch("/api/me", { credentials: "include" }))
  def me_view(request):
      return JsonResponse({"username": request.user.username})
js: |
  // JWT: токен надо хранить и прикладывать самим
  const token = localStorage.getItem("token");
  const res = await fetch("/api/me", {
    headers: { Authorization: `Bearer ${token}` },
  });
note: |
  С cookie фронтенду почти ничего не нужно делать: браузер прикладывает её сам,
  а JS её даже не видит. С JWT в localStorage токен хранит и отправляет ваш код —
  и любой другой скрипт на странице тоже может его взять.
```

## Частые ошибки
- **Секреты в JWT.** Данные токена читает любой: base64 не шифрует.
- **JWT в `localStorage` «потому что так проще».** Любой скрипт на странице, включая скрипт из взломанного npm-пакета, заберёт токен.
- **Долгоживущий токен без отзыва.** Украденный токен на месяц — месяц доступа.
- **Своя проверка подписи через `==`.** Сравнение подписей — только `hmac.compare_digest`, иначе время ответа подсказывает правильные байты (подробнее — в уроке про вход по коду).
- **Фронтенд и API на разных сайтах без необходимости.** Сторонние cookie браузеры режут; проще один адрес через прокси.

:::think Почему JWT, которому «не нужно хранилище на сервере», в реальных системах всё равно обрастает хранилищем?
Потому что почти всем нужно уметь выгнать пользователя: украли телефон, сменили пароль, уволили сотрудника. Отозвать можно только то, о чём сервер помнит. Как только появляется список отозванных токенов или таблица refresh-токенов, сервер снова хранит состояние — то, от чего JWT обещал избавить. Для веб-приложения с одним бэкендом сессия даёт то же самое проще: состояние на сервере с первого дня, а в браузере — только ключ, который не видит JavaScript.
:::

```exercise
id: quiz-xss
type: quiz
prompt: |
  На страницу попал чужой скрипт (XSS). Что верно? Выберите все верные варианты.
options:
  - "JWT из localStorage скрипт может отправить на свой сервер"
  - "Cookie sessionid с HttpOnly скрипт прочитать не может"
  - "С HttpOnly-cookie XSS безвреден полностью"
  - "Украденный JWT нельзя отозвать до истечения срока без дополнительных механизмов"
answer: [0, 1, 3]
explain: |
  HttpOnly защищает саму cookie, но не отменяет XSS: скрипт всё ещё может
  отправлять запросы от имени пользователя, пока открыта вкладка. Зато он не
  унесёт «ключ» с собой, а сессию можно удалить на сервере.
```

```exercise
id: logout-everywhere
type: code
title: Выйти на всех устройствах
django: true
prompt: |
  Напишите функцию `logout_everywhere(user)`: она удаляет все сессии этого
  пользователя (и только его) и возвращает, сколько удалила.

  У каждой записи `Session` есть метод `get_decoded()` — словарь данных
  сессии. id пользователя лежит там строкой под ключом `"_auth_user_id"`.
starter: |
  from django.contrib.sessions.models import Session

  def logout_everywhere(user):
      count = Session.objects.count()
      Session.objects.all().delete()
      return count
solution: |
  from django.contrib.sessions.models import Session

  def logout_everywhere(user):
      deleted = 0
      for session in Session.objects.all():
          if session.get_decoded().get("_auth_user_id") == str(user.pk):
              session.delete()
              deleted += 1
      return deleted
check: |
  from django.contrib.auth.models import User
  from django.http import JsonResponse
  from django.urls import path
  from django_lab import client

  def me_view(request):
      if not request.user.is_authenticated:
          return JsonResponse({"detail": "Нужно войти"}, status=401)
      return JsonResponse({"username": request.user.username})

  urls = [path("me/", me_view)]
  User.objects.all().delete()
  anna = User.objects.create_user("anna", password="x")
  boris = User.objects.create_user("boris", password="x")
  devices = {}
  for name, user in [("anna-laptop", anna), ("anna-phone", anna), ("boris-laptop", boris)]:
      devices[name] = client(urls)
      devices[name].force_login(user)
  result = logout_everywhere(anna)
  assert result == 2, f"У anna было 2 сессии, функция вернула {result!r}"
  for name in ["anna-laptop", "anna-phone"]:
      assert devices[name].get("/me/").status_code == 401, f"{name}: после выхода везде ожидали 401"
  assert devices["boris-laptop"].get("/me/").status_code == 200, "Сессия boris не должна пострадать"
  assert logout_everywhere(anna) == 0, "Повторный вызов: сессий anna уже нет, ожидали 0"
hints:
  - Пройдите по всем сессиям и смотрите, чей в них `_auth_user_id`.
  - "`session.get_decoded().get(\"_auth_user_id\")` — строка, поэтому сравнивайте с `str(user.pk)`."
  - "`for session in Session.objects.all(): if session.get_decoded().get(\"_auth_user_id\") == str(user.pk): session.delete(); deleted += 1`."
explain: |
  Сессия живёт на сервере, поэтому «выйти везде» — это удалить её записи.
  Перебор всех сессий подходит для небольшой базы; на больших проектах хранят
  связь «пользователь → сессии» отдельно. Ещё один встроенный способ: смена
  пароля сама делает старые сессии недействительными.
```

```exercise
id: quiz-jwt-read
type: quiz
prompt: |
  У вас в руках чужой JWT, но нет секретного ключа сервера. Что из этого
  можно сделать?
options:
  - "Ничего: без ключа токен не прочитать"
  - "Прочитать данные из токена, но не изменить их незаметно"
  - "Изменить данные, например is_staff, и сервер примет токен"
  - "Узнать секретный ключ, раскодировав подпись"
answer: 1
explain: |
  Данные JWT закодированы base64url, а не зашифрованы: прочитать их может
  любой. Изменить нельзя — подпись перестанет сходиться. Ключ из подписи не
  восстановить: HMAC работает в одну сторону. Но сам украденный токен
  можно предъявить серверу как есть — поэтому его нельзя отдавать скриптам.
```

## Итог
- JWT — три части через точку: заголовок, данные, подпись; данные читает любой, подделать без ключа нельзя.
- JWT хранит данные в токене; сессия — на сервере, в cookie только ключ.
- XSS забирает токен из `localStorage`, но не может прочитать `HttpOnly`-cookie.
- Сессию можно отозвать сразу — удалить запись; JWT живёт до `exp`.
- Для фронтенда на другом адресе — прокси в Next или CORS с `credentials: "include"`; помните разницу между origin и site.

# CSRF: чужой сайт от вашего имени {#csrf}

## Зачем это
Cookie браузер прикладывает сам — даже к запросу, который запустил чужой
сайт. CSRF-защита не даёт такому запросу что-то изменить.

Именно эта «услужливость» браузера делает вход по cookie удобным: фронтенду не нужно ничего хранить и прикладывать. Но браузер не спрашивает, кто попросил отправить запрос, — ваша страница или чужая. В прошлом уроке JWT в заголовке не имел этой проблемы, потому что заголовок кладёт ваш код. С cookie нужна отдельная защита, и Django включает её с первого дня.

## Пример руками: атака по шагам
Проследим атаку на кнопку «Взять книгу» — сначала без защиты:

| Шаг | Что происходит | Что видит сервер «Библиотеки» |
|---|---|---|
| 1 | Анна входит в «Библиотеку», у браузера есть `sessionid` | вход Анны |
| 2 | Анна открывает в соседней вкладке страницу злоумышленника | ничего |
| 3 | на той странице скрытая форма сама отправляет POST на `/api/books/5/take` | — |
| 4 | браузер прикладывает к запросу cookie `sessionid` Анны | POST от Анны с верной сессией |
| 5 | сервер выдаёт книгу «Анне» | всё выглядит законно |

Злоумышленник ни разу не видел cookie Анны и не мог её прочитать. Ему это и не нужно: браузер сам подставил её в запрос. Защита должна отличить запрос со страницы «Библиотеки» от запроса с чужой страницы — а единственное, что чужая страница не может сделать, это прочитать данные «Библиотеки».

## Как это устроено
**CSRF** (cross-site request forgery, подделка межсайтового запроса): вы
вошли в «Библиотеку», а потом открыли страницу злоумышленника. На ней —
невидимая форма, которая сама отправляется на ваш сайт:

```text
<form action="https://library.example.com/api/books/5/take" method="post"></form>
<script>document.forms[0].submit()</script>
```

Браузер отправит запрос вместе с вашей cookie `sessionid` — и сервер решит,
что это вы. Защита Django из двух частей:

1. cookie `csrftoken` со случайным значением (её JS читать может);
2. каждый POST/PUT/PATCH/DELETE должен принести то же значение в заголовке
   `X-CSRFToken` (или в поле формы `csrfmiddlewaretoken`).

Чужой сайт не может прочитать ваши cookie, поэтому не может и положить
нужный заголовок. `CsrfViewMiddleware` сравнивает значения и при несовпадении
отвечает 403. Ещё один слой — `SameSite=Lax`: на POST с чужого сайта браузер
cookie вообще не приложит.

```python django
from django.contrib.auth.models import User
from django.http import JsonResponse
from django.middleware.csrf import get_token
from django.urls import path
from django.views.decorators.http import require_POST
from django_lab import client

def csrf_view(request):
    return JsonResponse({"csrftoken": get_token(request)})

@require_POST
def take_book(request, book_id):
    return JsonResponse({"taken": book_id, "by": request.user.username})

urls = [path("csrf/", csrf_view), path("books/<int:book_id>/take/", take_book)]
c = client(urls, enforce_csrf_checks=True)
c.force_login(User.objects.create_user("anna"))

r = c.post("/books/5/take/")
print("Без токена:", r.status_code)

token = c.get("/csrf/").json()["csrftoken"]
print("Cookie csrftoken есть:", "csrftoken" in c.cookies)
r = c.post("/books/5/take/", headers={"X-CSRFToken": token})
print("С токеном:", r.status_code, r.json())
```

Тестовый клиент Django по умолчанию проверку CSRF пропускает — для тестов
защиты есть `enforce_csrf_checks=True`. В Ninja для входа по сессии
(`auth=django_auth`) CSRF проверяется автоматически.

## Токен каждый раз другой
Если вызвать `get_token` дважды, строки получатся разными. Проверим, примет ли сервер обе:

```python django
from django.contrib.auth.models import User
from django.http import JsonResponse
from django.middleware.csrf import get_token
from django.urls import path
from django.views.decorators.http import require_POST
from django_lab import client

def csrf_view(request):
    return JsonResponse({"csrftoken": get_token(request)})

@require_POST
def take_book(request, book_id):
    return JsonResponse({"taken": book_id})

c = client([path("csrf/", csrf_view), path("books/<int:book_id>/take/", take_book)],
           enforce_csrf_checks=True)
c.force_login(User.objects.create_user("anna"))
t1 = c.get("/csrf/").json()["csrftoken"]
t2 = c.get("/csrf/").json()["csrftoken"]
secret = c.cookies["csrftoken"].value
print(len(t1), len(t2), t1 != t2, len(secret))
for token in [t1, t2, secret, "x" * 32]:
    print(c.post("/books/5/take/", headers={"X-CSRFToken": token}).status_code)
```

В cookie лежит секрет из 32 символов, а `get_token` каждый раз выдаёт новую строку из 64: секрет, перемешанный со случайной маской. Сервер снимает маску и сравнивает секреты, поэтому принимает и `t1`, и `t2`, и сам секрет. Чужая строка `xxx…` получила 403. Маска нужна против атаки BREACH: когда ответы сжимаются, одинаковый секрет на каждой странице помогает подбирать его по размеру ответа. Меняющаяся строка не даёт такой зацепки.

## Почему отказ: три причины
На каждый отказ Django пишет в журнал причину. Это настоящие строки из журнала тренажёра для трёх разных ошибок:

```text
Forbidden (CSRF cookie not set.): /books/5/take/
Forbidden (CSRF token from the 'X-Csrftoken' HTTP header incorrect.): /books/5/take/
Forbidden (Origin checking failed - https://evil.example does not match any trusted origins.): /books/5/take/
```

Первая — у браузера нет cookie `csrftoken`: фронтенд ни разу не запросил адрес, который её ставит. Вторая — заголовок есть, но значение не то: устаревший или чужой токен. Третья — заголовок `Origin`, который браузер сам ставит на POST, указывает на чужой сайт. Django сверяет его с адресом своего сайта и со списком `CSRF_TRUSTED_ORIGINS`.

Третья причина встречается и без всякой атаки — при выкладке. Если Django стоит за nginx, который принимает HTTPS, сам Django видит обычный HTTP и считает, что `https://library.example.com` в `Origin` — чужой адрес. Мы проверяли это на стенде с nginx и TLS: POST падал с «Origin checking failed», пока не были выставлены обе настройки — `proxy_set_header X-Forwarded-Proto $scheme` в nginx и `SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")` в Django. Одной из двух мало.

Для обычных view ответ на отказ — HTML-страница 403. В Ninja с `django_auth` — JSON `{"detail": "CSRF check Failed"}` (глава 13).

## Что закрывает SameSite=Lax
`SameSite=Lax` — второй слой защиты, и полезно знать его границы. Атрибут решает, отправит ли браузер cookie, если запрос начался на чужом сайте:

| Запрос с чужого сайта | Cookie с `SameSite=Lax` |
|---|---|
| переход по ссылке (GET верхнего уровня) | отправит |
| отправка формы методом POST | не отправит |
| `fetch` или `XMLHttpRequest` | не отправит |
| картинка `<img src=...>` или `<iframe>` | не отправит |

Первая строка — причина, по которой GET не должен ничего менять: переход по ссылке приходит с cookie. Остальные строки закрывают классическую атаку из таблицы выше. Но полагаться только на `SameSite` не стоит: поддомены одного сайта для него «свои», и уязвимость на любом поддомене открывает дорогу. Токен работает независимо от этого.

## Токен в обычной HTML-форме
В формах на шаблонах Django токен вставляет тег `{% csrf_token %}`. Посмотрим, во что он превращается:

```python django
from django.template import engines
from django.test import RequestFactory

request = RequestFactory().get("/")
template = engines["django"].from_string("<form method='post'>{% csrf_token %}</form>")
html = template.render({}, request)
print(html[:75])
print(len(html.split('value="')[1].split('"')[0]))
```

Это скрытое поле `csrfmiddlewaretoken` с тем же 64-символьным маскированным токеном. Форма отправляет его вместе с остальными полями, и middleware находит его в теле запроса, а не в заголовке. Для фронтенда на React или Next форм Django нет, поэтому токен передают заголовком `X-CSRFToken`.

На фронтенде это выглядит так:

```ts
function getCookie(name: string) {
  return document.cookie.split("; ").find((c) => c.startsWith(name + "="))?.split("=")[1];
}

await fetch("/api/csrf", { credentials: "include" }); // Django поставит cookie csrftoken

await fetch("/api/books/5/take", {
  method: "POST",
  credentials: "include",
  headers: { "X-CSRFToken": getCookie("csrftoken") ?? "" },
});
```

```vs
python: |
  # static
  # settings.py — значения по умолчанию
  CSRF_COOKIE_NAME = "csrftoken"
  CSRF_HEADER_NAME = "HTTP_X_CSRFTOKEN"   # заголовок X-CSRFToken
  CSRF_TRUSTED_ORIGINS = ["https://library.example.com"]
js: |
  // csurf / csrf-csrf в Express — та же схема «double submit»
  app.use(doubleCsrfProtection);
  app.get("/csrf", (req, res) => res.json({ token: generateToken(req, res) }));
note: |
  В Express CSRF-защиту ставят отдельной библиотекой (и её часто забывают). В Django
  CsrfViewMiddleware включён в новом проекте с самого начала. Если фронтенд на
  другом домене, его адрес нужно добавить в CSRF_TRUSTED_ORIGINS.
```

:::trap Ловушка: GET, который что-то меняет
Middleware не проверяет GET, HEAD и OPTIONS: они по договорённости
«безопасные», только читают. Если GET выдаёт книгу, хватит ссылки на чужом
сайте — по клику браузер откроет её с вашими cookie (`SameSite=Lax` это
разрешает). А ещё GET-ссылки открывают предзагрузчики, превью в
мессенджерах и поисковые роботы. Всё, что меняет данные, — только POST,
PUT, PATCH или DELETE.
:::

## Когда `csrf_exempt` уместен
Декоратор `@csrf_exempt` выключает проверку для одного view. Он нужен, когда запрос приходит не из браузера с cookie, а от другой программы: например, платёжный сервис сообщает об оплате на адрес-вебхук. У такого запроса нет ни cookie, ни токена, а защита строится иначе — проверкой подписи, которую сервис ставит своим секретным ключом. Для любого адреса, который полагается на cookie сессии, `csrf_exempt` означает открытую дверь.

## Частые ошибки
- **`csrf_exempt`, «потому что 403 мешает».** Ошибка 403 говорит, что фронтенд не прислал токен; чинить нужно фронтенд.
- **Нет `credentials: "include"` в `fetch` на другой адрес.** Браузер не отправит cookie, и Django увидит анонима.
- **Фронтенд на другом домене без `CSRF_TRUSTED_ORIGINS`.** «Origin checking failed» на каждом POST.
- **HTTPS за прокси без `SECURE_PROXY_SSL_HEADER`.** Та же ошибка, но только на сервере.
- **Изменения через GET.** Ссылка на чужом сайте сработает, токен не проверяется.

:::think Почему чужая страница не может просто прочитать cookie `csrftoken`, если её может прочитать JavaScript?
JavaScript видит cookie только своего сайта. Скрипт на странице `evil.example` получает через `document.cookie` cookie сайта `evil.example`, а cookie «Библиотеки» для него не существуют — это правило одного источника (same-origin policy). Поэтому `csrftoken` можно не прятать от JavaScript: читать его может только код «Библиотеки», а именно ему он и нужен. А вот если на странице самой «Библиотеки» выполнился чужой скрипт (XSS), он прочитает и токен — поэтому защита от CSRF не спасает от XSS, это разные дыры.
:::

```exercise
id: order-csrf
type: order
prompt: Расставьте по порядку, как фронтенд на React делает защищённый POST в Django.
items:
  - "Фронтенд делает GET /api/csrf, и Django ставит cookie csrftoken"
  - "JavaScript читает csrftoken из document.cookie"
  - "fetch отправляет POST с credentials: \"include\" и заголовком X-CSRFToken"
  - "CsrfViewMiddleware сравнивает заголовок со значением cookie"
  - "Значения совпали — выполняется view"
explain: |
  Cookie браузер приложит к запросу сам, а заголовок может поставить только код
  с вашего же сайта — у чужого нет доступа к вашим cookie. На этом различии и
  держится защита.
```

```exercise
id: fix-get-take
type: fix
title: Книга выдаётся по ссылке
django: true
prompt: |
  View выдачи книги отвечает на любой метод. Значит, достаточно ссылки
  `<a href="https://library.example.com/books/1/take/">` в письме или на чужом
  сайте, чтобы книга «выдалась» сама. Сделайте так, чтобы view принимал только
  POST: GET должен получать 405 и ничего не менять.
starter: |
  from django.db import models
  from django.http import JsonResponse
  from django.urls import path
  from django.views.decorators.http import require_POST
  from django_lab import create_tables

  class Book(models.Model):
      title = models.CharField(max_length=200)
      is_available = models.BooleanField(default=True)

  create_tables(Book)

  def take_book(request, book_id):
      if not request.user.is_authenticated:
          return JsonResponse({"detail": "Нужно войти"}, status=401)
      book = Book.objects.get(id=book_id)
      book.is_available = False
      book.save()
      return JsonResponse({"id": book.id, "is_available": book.is_available})

  urlpatterns = [path("books/<int:book_id>/take/", take_book)]
solution: |
  from django.db import models
  from django.http import JsonResponse
  from django.urls import path
  from django.views.decorators.http import require_POST
  from django_lab import create_tables

  class Book(models.Model):
      title = models.CharField(max_length=200)
      is_available = models.BooleanField(default=True)

  create_tables(Book)

  @require_POST
  def take_book(request, book_id):
      if not request.user.is_authenticated:
          return JsonResponse({"detail": "Нужно войти"}, status=401)
      book = Book.objects.get(id=book_id)
      book.is_available = False
      book.save()
      return JsonResponse({"id": book.id, "is_available": book.is_available})

  urlpatterns = [path("books/<int:book_id>/take/", take_book)]
check: |
  from django.contrib.auth.models import User
  from django.http import JsonResponse
  from django.middleware.csrf import get_token
  from django.urls import path
  from django_lab import client

  def csrf_view(request):
      return JsonResponse({"csrftoken": get_token(request)})

  Book.objects.all().delete()
  User.objects.all().delete()
  book = Book.objects.create(title="Мастер и Маргарита")
  c = client(urlpatterns + [path("csrf/", csrf_view)], enforce_csrf_checks=True)
  c.force_login(User.objects.create_user("anna"))
  url = f"/books/{book.id}/take/"

  r = c.get(url)
  book.refresh_from_db()
  assert book.is_available, "GET-запрос выдал книгу — так быть не должно"
  assert r.status_code == 405, f"GET: ожидали 405 Method Not Allowed, получили {r.status_code}"
  r = c.post(url)
  book.refresh_from_db()
  assert r.status_code == 403 and book.is_available, f"POST без CSRF-токена должен получить 403, получили {r.status_code}"
  token = c.get("/csrf/").json()["csrftoken"]
  r = c.post(url, headers={"X-CSRFToken": token})
  assert r.status_code == 200, f"POST с токеном: ожидали 200, получили {r.status_code}"
  book.refresh_from_db()
  assert not book.is_available, "После POST с токеном книга должна стать недоступной"
hints:
  - Ограничить методы view можно декоратором из `django.views.decorators.http` — он уже импортирован.
  - "`@require_POST` отвечает 405 на всё, кроме POST, ещё до вызова функции."
  - "Поставьте строку `@require_POST` прямо над `def take_book(request, book_id):`."
explain: |
  `@require_POST` отсекает GET ответом 405, а для POST включается
  `CsrfViewMiddleware`: без заголовка `X-CSRFToken` — 403. GET-ссылка с чужого
  сайта больше ничего не меняет, а подделать POST без токена нельзя.
```

```exercise
id: quiz-csrf-methods
type: quiz
prompt: |
  Вошедшая читательница отправляет запросы без заголовка `X-CSRFToken`.
  Какой из них `CsrfViewMiddleware` пропустит?
options:
  - "GET /api/loans/"
  - "POST /api/books/5/take"
  - "DELETE /api/loans/7"
  - "PATCH /api/profile"
answer: 0
explain: |
  GET, HEAD, OPTIONS и TRACE считаются безопасными: они только читают, и
  проверку CSRF для них Django не выполняет. Все методы, которые меняют
  данные, без токена получат 403. Отсюда правило: GET ничего не меняет.
```

## Итог
- CSRF — чужой сайт отправляет запрос, а браузер прикладывает ваши cookie.
- Защита: cookie `csrftoken` + то же значение в заголовке `X-CSRFToken`; иначе 403.
- Токен из `get_token` каждый раз разный (маска), сервер принимает любой с тем же секретом.
- Причины отказа — в журнале: нет cookie, неверный токен, чужой `Origin`; за HTTPS-прокси нужен `SECURE_PROXY_SSL_HEADER`.
- GET, HEAD, OPTIONS не проверяются — поэтому они не должны ничего менять.
- `enforce_csrf_checks=True` в тестовом клиенте; `CSRF_TRUSTED_ORIGINS` для фронтенда на другом домене.


# Хеширование паролей {#passwords}

## Зачем это
Базы утекают: через бэкап, ошибку в доступе, SQL-инъекцию. Пароль из базы не должен превращаться в пароль от почты пользователя.

Почему именно от почты? Потому что люди повторяют пароли. Читательница придумала `library-2026` для библиотеки, и с большой вероятностью тот же пароль стоит у неё на почте или в интернет-магазине. Тот, кто украл базу библиотеки, первым делом пробует пары «email и пароль» на других сайтах. Поэтому задача ставится жёстко: даже если таблица `auth_user` целиком оказалась у злоумышленника, пароли из неё должны остаться неизвестными или хотя бы очень дорогими для подбора.

В этом уроке мы пройдём четыре способа хранить пароль, от худшего к тому, что делает Django, и для каждого посмотрим, что получает укравший базу. Каждый следующий способ закрывает дыру предыдущего, поэтому правила вроде «нужна соль» перестанут быть заклинаниями.

## Пример руками: четыре способа хранить пароль
Представим библиотеку на 1000 читателей. У троих из них пароль `123456`, один из самых частых паролей в мире. База утекла. Что видит злоумышленник в строке Анны и что он может с этим сделать?

| Как хранится | Что лежит в базе у Анны | Что получает укравший базу |
|---|---|---|
| открытым текстом | `123456` | все пароли сразу, без усилий |
| хеш SHA-256 | `8d969eef6ecad3c2…` | у троих читателей одинаковые строки, значит, и пароль один; популярные пароли находятся по заранее посчитанным таблицам за секунды |
| SHA-256 с солью | `Qx7f$1c9b…` | заготовки бесполезны, совпадений не видно; но каждый пароль по-прежнему перебирается со скоростью миллионы вариантов в секунду |
| медленный хеш с солью | `pbkdf2_sha256$1500000$…` | каждая попытка стоит как полтора миллиона хешей, перебор растягивается на годы |

Хеш во второй строке настоящий, только сокращён; соль и хеш в третьей придуманы для примера.

Каждая строка закрывает одну дыру предыдущей. Хеш прячет сам пароль. Соль прячет совпадения и ломает заготовки. Медленность делает перебор дорогим. Разберём их по очереди, с кодом и замерами.

## Как это устроено
Пароль никогда не хранят — хранят **хеш**: результат односторонней функции. Из хеша пароль не восстановить, но можно проверить: захешировать введённое и сравнить.

```python
import hashlib

print(hashlib.sha256(b"library-2026").hexdigest())
print(hashlib.sha256(b"library-2026").hexdigest())
print(hashlib.sha256(b"library-2027").hexdigest())
```

Три строки показывают три свойства хеша. Один и тот же пароль всегда даёт один и тот же хеш, поэтому проверка и работает: при входе сервер хеширует введённое и сравнивает с сохранённым. Пароль, который отличается одной цифрой, даёт совсем другую строку, и по хешу не понять, насколько близко вы подобрались. А обратного пути нет: фарш невозможно провернуть назад. Узнать пароль по хешу можно только перебором: брать варианты, хешировать каждый и ждать, пока строка совпадёт.

Длина хеша не зависит от длины пароля. У SHA-256 это всегда 64 шестнадцатеричных символа (32 байта), хоть для пароля из одной буквы, хоть для целой книги.

## Соль: одинаковые пароли — разные хеши
Посмотрим на вторую строку таблицы в коде. Трём читателям с паролем `123456` посчитаем хеш без соли, а потом с **солью** — случайной строкой, которую добавляют к паролю перед хешированием и хранят рядом с хешем. Чтобы строки помещались, печатаем первые 16 символов хеша:

```python
import hashlib
import secrets

def sha(text):
    return hashlib.sha256(text.encode()).hexdigest()[:16]

print("Без соли:")
for name in ["anna", "boris", "vika"]:
    print(" ", name, sha("123456"))

print("С солью:")
stored = {}
for name in ["anna", "boris", "vika"]:
    salt = secrets.token_hex(4)
    stored[name] = salt + "$" + sha(salt + "123456")
    print(" ", name, stored[name])

def check(password, line):
    salt, digest = line.split("$")
    return sha(salt + password) == digest

print(check("123456", stored["anna"]), check("123457", stored["anna"]))
```

Без соли три строки одинаковые: злоумышленник сразу видит, что у трёх человек один пароль, и подбирает его один раз на всех. С солью строки разные, а при каждом запуске ещё и новые. Проверка при этом работает: функция `check` берёт соль из сохранённой строки, хеширует с ней введённый пароль и сравнивает результат.

Соль не секрет, она лежит в базе рядом с хешем. Её работа в другом: сделать хеш каждого пользователя уникальным. Отсюда два следствия.

Первое: **заготовки перестают работать**. Без соли можно один раз заранее посчитать хеши десяти миллионов популярных паролей и потом находить их в любой украденной базе простым поиском. С солью заготовка должна быть своей для каждой соли, а солей столько же, сколько пользователей. Заготавливать бессмысленно.

Второе: перебор приходится вести **для каждого пользователя отдельно**. Без соли один посчитанный хеш сравнивается сразу со всей базой. С солью попытка «а вдруг у Анны `qwerty`» ничего не говорит о Борисе.

Но соль не делает перебор медленнее: одна попытка — по-прежнему один быстрый хеш.

## Медленный хеш: дорого взломщику, незаметно человеку
SHA-256 и MD5 создавались быстрыми: чтобы проверять целостность файлов, им нужно перемалывать гигабайты в секунду. Для паролей это плохо, видеокарта перебирает миллиарды вариантов в секунду. Нужны **медленные** хеши. Самый простой способ замедлить хеш — повторить его много раз подряд, подавая результат на вход следующему кругу. Замерим, во сколько раз это удорожает одну попытку:

```python
import hashlib
import time

def slow_hash(password, salt, rounds):
    data = (salt + password).encode()
    for _ in range(rounds):
        data = hashlib.sha256(data).digest()
    return data.hex()

start = time.perf_counter()
for i in range(20_000):
    hashlib.sha256(f"guess{i}".encode()).digest()
fast = (time.perf_counter() - start) / 20_000

start = time.perf_counter()
slow_hash("guess", "Qx7f", 100_000)
slow = time.perf_counter() - start

print(f"Один SHA-256:     {1 / fast:>12,.0f} попыток в секунду")
print(f"100 000 повторов: {1 / slow:>12,.1f} попыток в секунду")
print(f"Перебор медленнее в {slow / fast:,.0f} раз")
```

У нас в тренажёре в разных запусках вышло от 1,1 до 1,5 миллиона быстрых попыток в секунду и около 25 медленных: перебор подорожал в десятки тысяч раз. На вашем компьютере числа будут другими, а порядок разницы тем же. Ровно в 100 000 раз не выходит, потому что в быстром цикле время уходит ещё и на сборку строки-кандидата.

Настоящие медленные хеши устроены сложнее, но идея та же. **PBKDF2** в Django 6.1 повторяет HMAC-SHA256 1 500 000 раз. **bcrypt** и **scrypt** — другие алгоритмы с той же целью. **Argon2** вдобавок требует много памяти на каждую попытку, а у видеокарты памяти на одно ядро мало, поэтому перебор на ней дорожает ещё сильнее.

Настоящий PBKDF2 мы замерили на обычном CPython 3.14: в тренажёре функции `hashlib.pbkdf2_hmac` нет, к этому вернёмся ниже.

```python static
import hashlib
import time

start = time.perf_counter()
for i in range(100_000):
    hashlib.sha256(f"guess{i}".encode()).digest()
sha_time = (time.perf_counter() - start) / 100_000

start = time.perf_counter()
hashlib.pbkdf2_hmac("sha256", b"library-2026", b"0123456789abcdef", 1_500_000)
pbkdf2_time = time.perf_counter() - start

print(f"SHA-256: {1 / sha_time:,.0f} попыток в секунду")
print(f"PBKDF2, 1 500 000 повторов: {1 / pbkdf2_time:.1f} попыток в секунду")
print(f"Медленнее в {pbkdf2_time / sha_time:,.0f} раз")
```

```text
SHA-256: 2,593,893 попыток в секунду
PBKDF2, 1 500 000 повторов: 5.0 попыток в секунду
Медленнее в 519,508 раз
```

Для читательницы это 0,2 секунды на сервере при входе: среди загрузки страницы их не заметить. А теперь переведём замер в цену перебора. Возьмём словарь из 10 миллионов популярных паролей и одно ядро процессора:

| Как хранится | Перебрать словарь для одного читателя | Для всех 1000 читателей |
|---|---|---|
| SHA-256 без соли | около 4 секунд | те же 4 секунды: каждый хеш сверяется сразу со всей базой |
| SHA-256 с солью | около 4 секунд | около 64 минут |
| PBKDF2 с солью | около 23 дней | около 63 лет |

Это расчёт по нашему замеру, а не замер перебора. Видеокарта или сотня арендованных серверов ускорят каждую строку, но соотношение между строками останется. И одно ограничение: пароль `123456` всё равно найдётся в первой сотне попыток. Медленный хеш не спасает слабый пароль, поэтому проверка сложности при регистрации из первого урока тоже нужна.

## Как Django хранит пароль
Django всё это делает сам. Формат поля `password` — `алгоритм$итерации$соль$хеш`. Вот настоящая строка из проекта на Django 6.1 для пароля `library-2026`:

```text
pbkdf2_sha256$1500000$dbeDamLEZl34weupbi5gTV$Wq6ryB/72tIP3Pl4mmLBfDY/QLCR42WpF49KxU1p/ts=
```

| Часть | Что это | Зачем хранится |
|---|---|---|
| `pbkdf2_sha256` | алгоритм | чтобы знать, чем проверять этот пароль |
| `1500000` | число повторов | чтобы новые пароли считались с бо́льшим числом, а старые продолжали проверяться |
| `dbeDamLEZl34weupbi5gTV` | соль, 22 случайных символа | своя у каждого пароля |
| `Wq6ryB/…/ts=` | сам хеш, 32 байта в base64 | с ним сравнивают при входе |

Всё, что нужно для проверки, лежит в одной строке. Поэтому один и тот же пароль каждый раз даёт новую строку (новая соль), и поэтому в одной таблице спокойно уживаются хеши разных алгоритмов.

В коде с хешами работают так:

```python django
from django.contrib.auth.hashers import check_password, make_password
from django.contrib.auth.models import User

print(make_password("library-2026"))
print(make_password("library-2026"))

anna = User.objects.create_user("anna", password="library-2026")
print(anna.check_password("library-2026"), anna.check_password("Library-2026"))

anna.set_password("new-library-2026")
anna.save()
print(anna.check_password("new-library-2026"))
```

`set_password` только меняет поле в объекте, не забывайте `save()`. `check_password` достаёт из строки алгоритм, число повторов и соль, считает хеш введённого пароля теми же параметрами и сравнивает.

:::note Почему в тренажёре MD5
Посмотрите на вывод: в тренажёре хеши начинаются с `md5$`, и числа повторов в них нет. Причин две. В Python для браузера нет функции `hashlib.pbkdf2_hmac`, на которой построен PBKDF2 в Django: мы проверили, `PBKDF2PasswordHasher` там падает с `AttributeError`. А даже будь она, полтора миллиона повторов на каждый `create_user` тормозили бы каждую задачу. Быстрый MD5 — только для учебной песочницы. В настоящем проекте оставьте значение по умолчанию (PBKDF2) или поставьте Argon2 первым в `PASSWORD_HASHERS` (`pip install "django[argon2]"`).
:::

## Django обновляет хеш сам
Число повторов растёт почти с каждой версией Django, потому что компьютеры становятся быстрее: в Django 5.2 их было 1 000 000, в 6.1 стало 1 500 000. Что тогда происходит с паролями, посчитанными по-старому? Ничего плохого. Число повторов записано в самой строке, и Django проверяет пароль именно с ним. А после успешного входа, в единственный момент, когда сервер знает пароль в открытом виде, пересчитывает хеш по новым правилам и сохраняет.

Мы проверили это на настоящем проекте: записали пользователю хеш с 1 200 000 повторов и вошли. Строки обрезаны до 30 символов:

```text
было: pbkdf2_sha256$1200000$iO5LJ8Ci
вход: anna
стало: pbkdf2_sha256$1500000$XyyEftby
```

Так же переезжают и на другой алгоритм. Список `PASSWORD_HASHERS` читается так: первым считаются все новые хеши, а остальные нужны, чтобы проверять старые.

```python static
# settings.py
PASSWORD_HASHERS = [
    "django.contrib.auth.hashers.Argon2PasswordHasher",
    "django.contrib.auth.hashers.PBKDF2PasswordHasher",  # чтобы читались старые хеши
]

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
]
```

С Argon2 на первом месте новые пароли и пароли вошедших пользователей постепенно переедут на Argon2, а те, кто давно не заходил, останутся на PBKDF2 и по-прежнему смогут войти. Но если алгоритм из списка убрать, его хеши станет нечем проверять. Мы убрали из списка MD5, и для пользователя с MD5-хешем `authenticate` вернул `None` при верном пароле. Такому пользователю остаётся только сбросить пароль.

## Смена пароля выкидывает другие устройства
В уроке про сессии мы видели в сессии ключ `_auth_user_hash`, отпечаток хеша пароля. Теперь понятно, зачем он. Пароль меняют, когда подозревают, что его узнал кто-то ещё. Если бы чужая сессия после этого продолжала работать, смена пароля ничего бы не дала. Поэтому при каждом запросе Django сверяет отпечаток в сессии с текущим хешем, и после смены пароля старые сессии перестают подходить. Текущая тоже, если её не обновить вызовом `update_session_auth_hash`. Проверим на двух устройствах:

```python django
from django.contrib.auth import update_session_auth_hash
from django.contrib.auth.models import User
from django.http import JsonResponse
from django.urls import path
from django_lab import client

def me_view(request):
    if not request.user.is_authenticated:
        return JsonResponse({"detail": "Нужно войти"}, status=401)
    return JsonResponse({"username": request.user.username})

def change_view(request):
    request.user.set_password("new-library-2027")
    request.user.save()
    update_session_auth_hash(request, request.user)
    return JsonResponse({"ok": True})

anna = User.objects.create_user("anna", password="library-2026")
urls = [path("me/", me_view), path("change/", change_view)]
phone, laptop = client(urls), client(urls)
phone.force_login(anna)
laptop.force_login(anna)
print("до смены:", phone.get("/me/").status_code, laptop.get("/me/").status_code)

phone.get("/change/")
print("телефон:", phone.get("/me/").status_code)
print("ноутбук:", laptop.get("/me/").status_code)
```

Телефон, с которого меняли пароль, остался внутри благодаря `update_session_auth_hash`, а ноутбук получил 401: его сессия больше не подходит. Встроенные формы смены пароля Django делают этот вызов сами, а в своём API о нём нужно помнить. Уберите строку с `update_session_auth_hash` и запустите снова: выкинет и телефон. (Смена пароля по GET здесь только ради краткости примера; в настоящем API это POST, урок про CSRF объясняет почему.)

```vs
python: |
  # static
  user.set_password(raw)
  user.save()
  user.check_password(raw)
js: |
  import bcrypt from "bcrypt";

  user.passwordHash = await bcrypt.hash(raw, 12);
  await bcrypt.compare(raw, user.passwordHash);
note: |
  Идея та же: медленный хеш с солью внутри. В Node библиотеку и параметры вы
  выбираете сами; в Django всё настроено, а строка хеша хранит алгоритм и число
  повторов, поэтому их можно менять, не ломая старые пароли.
```

## Частые ошибки
- **`user.password = "..."` вместо `set_password`.** В базу ляжет открытый пароль, а войти с ним не получится: `check_password` не узнает формат. Мы видели это в первом уроке на `create` вместо `create_user`.
- **`set_password` без `save()`.** Хеш поменялся только в объекте Python, в базе остался старый.
- **Свой хеш через `hashlib.sha256`.** Быстрый и обычно без соли, это вторая строка таблицы из начала урока.
- **Одна соль на всех в `settings.py`.** Одинаковые пароли снова дают одинаковые хеши.
- **Убрать старый алгоритм из `PASSWORD_HASHERS`.** Пользователи со старыми хешами перестанут входить.
- **Пароль в журнале.** `logger.info(request.body)` на адресе входа запишет пароли в логи открытым текстом. В сигнале `user_login_failed` Django сам заменяет пароль звёздочками, а ваш журнал этого не сделает.

:::think Почему медленный хеш не мешает пользователю, но мешает взломщику?
Пользователь платит за медленность один раз, при входе: 0,2 секунды на сервере он не заметит. Взломщик платит столько же за каждую попытку, а попыток ему нужны миллионы на каждого пользователя. Цена одна, а число платежей различается в миллионы раз, поэтому для входа это доли секунды, а для перебора — годы. Есть и обратная сторона: каждая попытка входа занимает ядро сервера на 0,2 секунды, и сотня попыток в секунду займёт 20 ядер. Поэтому адрес входа обязательно ограничивают по частоте — об этом в уроке про вход по коду.
:::

```exercise
id: predict-salt
type: predict
django: true
prompt: Что напечатает этот код?
code: |
  from django.contrib.auth.hashers import check_password, make_password

  first = make_password("library-2026")
  second = make_password("library-2026")
  print(first == second)
  print(check_password("library-2026", first), check_password("library-2026", second))
  print(first.split("$")[0])
answer: |
  False
  True True
  md5
explain: |
  У каждого хеша своя случайная соль, поэтому строки разные, но обе проверку
  проходят: соль хранится внутри строки. Первая часть — алгоритм; в тренажёре
  это `md5` (почему — в заметке урока), в проекте будет `pbkdf2_sha256` или `argon2`.
```

```exercise
id: change-password
type: code
title: Смена пароля
django: true
prompt: |
  Напишите `change_password(user, old_password, new_password)`:

  - старый пароль неверный — `ValueError("Старый пароль неверный")`;
  - новый короче 8 символов — `ValueError("Новый пароль короче 8 символов")`;
  - новый совпадает со старым — `ValueError("Новый пароль совпадает со старым")`;
  - иначе пароль меняется и сохраняется в базе.

  Проверки — в этом порядке.
starter: |
  def change_password(user, old_password, new_password):
      user.password = new_password
      user.save()
solution: |
  def change_password(user, old_password, new_password):
      if not user.check_password(old_password):
          raise ValueError("Старый пароль неверный")
      if len(new_password) < 8:
          raise ValueError("Новый пароль короче 8 символов")
      if new_password == old_password:
          raise ValueError("Новый пароль совпадает со старым")
      user.set_password(new_password)
      user.save()
check: |
  from django.contrib.auth import authenticate
  from django.contrib.auth.models import User

  User.objects.all().delete()
  anna = User.objects.create_user("anna", password="library-2026")

  def must_fail(old, new, text):
      try:
          change_password(anna, old, new)
      except ValueError as e:
          assert str(e) == text, f"Ожидали ValueError({text!r}), получили ValueError({str(e)!r})"
      else:
          raise AssertionError(f"change_password(..., {old!r}, {new!r}) должна бросить ValueError({text!r})")
      assert authenticate(username="anna", password="library-2026"), "После ошибки старый пароль должен работать"

  must_fail("неверный", "new-library-2026", "Старый пароль неверный")
  must_fail("library-2026", "short", "Новый пароль короче 8 символов")
  must_fail("library-2026", "library-2026", "Новый пароль совпадает со старым")
  change_password(anna, "library-2026", "new-library-2026")
  stored = User.objects.get(username="anna").password
  assert stored != "new-library-2026", "Новый пароль лежит в базе открытым текстом — нужен set_password"
  assert authenticate(username="anna", password="new-library-2026"), "С новым паролем должно получаться войти — не забыли save()?"
  assert authenticate(username="anna", password="library-2026") is None, "Старый пароль больше не должен подходить"
hints:
  - "Старый пароль проверяет `user.check_password(...)`, новый ставит `user.set_password(...)`."
  - "Три `if ...: raise ValueError(...)` по порядку, затем `set_password` и `save()`."
  - "`if not user.check_password(old_password): raise ValueError(\"Старый пароль неверный\")` … в конце `user.set_password(new_password)` и `user.save()`."
explain: |
  `check_password` хеширует введённое с той же солью и сравнивает. `set_password`
  создаёт новый хеш с новой солью, а `save()` записывает его в базу. Пароль в
  открытом виде нигде не сохраняется.
```

```exercise
id: quiz-hash-format
type: quiz
prompt: |
  У читателя в поле `password` лежит строка
  `pbkdf2_sha256$1200000$iO5L…$…`, а проект обновили до Django 6.1, где
  повторов 1 500 000. Что произойдёт, когда читатель войдёт с верным паролем?
options:
  - "Вход не удастся: число повторов не совпадает с настройками"
  - "Вход удастся, и Django сохранит новый хеш с 1 500 000 повторов"
  - "Вход удастся, а хеш останется старым навсегда"
  - "Django потребует сменить пароль"
answer: 1
explain: |
  Число повторов записано в самой строке, поэтому старый хеш проверяется
  с ним. После успешного входа Django знает пароль в открытом виде и
  пересчитывает хеш по текущим правилам. На настоящем проекте `1200000`
  после входа сменилось на `1500000`.
```

## Итог
- Пароль не хранят — хранят медленный хеш с солью (PBKDF2, Argon2).
- Соль делает хеш каждого пароля уникальным: совпадения не видны, заготовки не работают.
- Медленность делает каждую попытку дорогой: 5 попыток PBKDF2 в секунду против миллионов SHA-256.
- Формат: `алгоритм$итерации$соль$хеш`; Django сам перехеширует при входе.
- `set_password` + `save()`, `check_password` — для проверки.
- Смена пароля закрывает остальные сессии; текущую сохраняет `update_session_auth_hash`.
- MD5 в тренажёре — только ради песочницы, в проекте так нельзя.

# Свой User {#custom-user}

## Зачем это
Часто входят по email, а не по имени, или пользователю нужны свои поля. Решать это надо в самом начале проекта — потом очень дорого.

Для «Библиотеки» это три вполне житейских желания: читатель входит по почте и не выдумывает себе имя, на одну почту не заводится два читателя, а для напоминаний о сроке нужен телефон. Стандартный `User` из коробки не умеет ни одного из трёх. В этом уроке заведём свою модель, разберём каждую её строку, посмотрим на настоящий вывод Django, когда своя модель появляется поздно, и на то, что делать, если проект уже запущен.

## Пример руками: чего не хватает стандартному User
Сложим желания библиотеки в таблицу:

| Что нужно библиотеке | Стандартный `User` | Свой `User` |
|---|---|---|
| входить по email | входит по `username`, email — необязательное поле | `USERNAME_FIELD = "email"` |
| один email — один читатель | email не уникален: двух Анн с одной почтой база примет | `unique=True` |
| никаких выдуманных имён | `username` обязателен | `username = None` |
| телефон для напоминаний | такого поля нет | обычное поле модели |
| через год ещё одно поле | только в отдельной модели | обычная миграция |

Каждую строку можно обойти и со стандартной моделью, ниже покажем как. Но каждый обход стоит кода, а иногда и лишнего запроса к базе на каждой странице. Своя модель решает всё в одном месте.

## Как это устроено
Свою модель пользователя наследуют от одного из двух классов:

- `AbstractUser` — всё, что есть у стандартного `User`, плюс ваши поля; можно и убрать лишнее (например, `username`);
- `AbstractBaseUser` — только пароль и `last_login`, остальное описываете сами (для прав добавляют `PermissionsMixin`).

Почти всегда хватает первого: вы получаете `is_staff`, `is_active`, права, группы и всё, на что рассчитывает админка, и меняете только то, что нужно. Вход по email на основе `AbstractUser`:

```python static
# accounts/models.py
from django.contrib.auth.models import AbstractUser, BaseUserManager
from django.db import models


class UserManager(BaseUserManager):
    use_in_migrations = True

    def create_user(self, email, password=None, **extra):
        if not email:
            raise ValueError("Нужен email")
        user = self.model(email=self.normalize_email(email), **extra)
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_superuser(self, email, password=None, **extra):
        extra.setdefault("is_staff", True)
        extra.setdefault("is_superuser", True)
        return self.create_user(email, password, **extra)


class User(AbstractUser):
    username = None
    email = models.EmailField("email", unique=True)

    USERNAME_FIELD = "email"   # по какому полю входят
    REQUIRED_FIELDS = []       # что ещё спросит createsuperuser

    objects = UserManager()
```

Разберём по строкам, зачем каждая:

- `username = None` убирает поле, унаследованное от `AbstractUser`;
- `unique=True` у `email` — уникальность проверяет сама база, а не только форма;
- `USERNAME_FIELD = "email"` — по этому полю `authenticate` ищет пользователя, и его же спрашивает форма входа в админку;
- `REQUIRED_FIELDS` — что ещё спросит `createsuperuser`; поле из `USERNAME_FIELD` класть туда нельзя, ниже покажем, как Django на это ругается;
- `objects = UserManager()` — свой менеджер. Стандартный `create_user` первым аргументом ждёт `username`, а этого поля больше нет. `normalize_email` — готовый метод `BaseUserManager`, а `use_in_migrations = True` делает менеджер доступным внутри миграций.

Модель подключают в настройках, а ссылаются на неё через настройку и функцию, а не через импорт класса:

```python static
# settings.py
AUTH_USER_MODEL = "accounts.User"

# library/models.py — ссылка на пользователя в модели
from django.conf import settings

class Loan(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="loans")

# в коде — функция, а не импорт класса
from django.contrib.auth import get_user_model
User = get_user_model()
```

Почему в начале: первая же миграция создаёт таблицу `auth_user`, а все `ForeignKey` на пользователя (выдачи, комментарии, логи) ссылаются на неё. Поменять `AUTH_USER_MODEL` потом — значит вручную переносить данные и переписывать миграции. Поэтому документация Django советует заводить свой `User` в каждом новом проекте, даже если пока хватает стандартного.

В тренажёре своего `User` нет, там стандартный:

```python django
from django.contrib.auth import get_user_model

User = get_user_model()
print(User, User.USERNAME_FIELD)
print(User._meta.get_field("email").unique)
```

`email` у стандартного `User` не уникален — ещё одна причина завести свой.

## Что скажет manage.py
Свою модель в тренажёре не подключить, поэтому дальше — вывод из настоящего проекта на Django 6.1 с приложением `accounts` и моделью выше. На чистой базе `migrate` применяет миграции в таком порядке (показан кусок из середины):

```text
  Applying auth.0012_alter_user_first_name_max_length... OK
  Applying accounts.0001_initial... OK
  Applying admin.0001_initial... OK
  Applying admin.0002_logentry_remove_auto_add... OK
```

Обратите внимание: `accounts` идёт раньше `admin`. Журнал действий админки (глава 12) ссылается на пользователя, поэтому его таблица может появиться только после таблицы пользователей. Сама таблица называется `accounts_user`, а `auth_user` в такой базе нет вовсе. Суперпользователь создаётся уже по email:

```text
$ DJANGO_SUPERUSER_PASSWORD=library-admin-2026 python manage.py createsuperuser --noinput --email admin@example.com
Superuser created successfully.
```

Две ошибки при заведении модели встречаются особенно часто. Первая: поле входа попало в `REQUIRED_FIELDS`. Django откажется запускаться с понятной подсказкой:

```text
SystemCheckError: System check identified some issues:

ERRORS:
accounts.User: (auth.E002) The field named as the 'USERNAME_FIELD' for a custom user model must not be included in 'REQUIRED_FIELDS'.
	HINT: The 'USERNAME_FIELD' is currently set to 'email', you should remove 'email' from the 'REQUIRED_FIELDS'.
```

Вторая: забыли свой менеджер. Модель остаётся со стандартным, и он требует имя, которого больше нет:

```text
TypeError: UserManager.create_user() missing 1 required positional argument: 'username'
```

## Почему потом дорого: опыт с живой базой
Мы проверили совет «решайте в начале» на деле. Запустили проект со стандартным пользователем и выполнили `migrate`. Потом добавили приложение `accounts` и `AUTH_USER_MODEL = "accounts.User"` и выполнили `migrate` снова:

```text
django.db.migrations.exceptions.InconsistentMigrationHistory: Migration admin.0001_initial is applied before its dependency accounts.0001_initial on database 'default'.
```

Переведём. В таблице `django_migrations` записано, что миграция админки уже применена, причём тогда она ссылалась на `auth_user`. Теперь та же миграция зависит от `accounts.0001_initial`, которой в базе никогда не было. История противоречит сама себе, и Django отказывается продолжать, чтобы не гадать.

Но даже если обойти эту ошибку, главная работа впереди. Все пользователи лежат в `auth_user`, а каждый `ForeignKey` в ваших таблицах (выдачи, отзывы, журнал админки) указывает на неё. Переезд — это новая таблица, копирование пользователей с теми же номерами, перенастройка всех внешних ключей и ручная правка истории миграций. На живой базе, с риском простоя. Отсюда дешёвая страховка для нового проекта, даже если стандартной модели пока хватает:

```python static
# accounts/models.py
from django.contrib.auth.models import AbstractUser


class User(AbstractUser):
    pass
```

Три строки сегодня, и любое изменение потом — обычная миграция.

## Email и регистр
`unique=True` у email защищает меньше, чем кажется. В том же проекте мы создали двух пользователей: `create_user("Anna@Example.COM", …)` и `create_user("anna@example.com", …)`. База приняла обоих, и поиск `email__iexact="anna@example.com"` нашёл две записи: `Anna@example.com` и `anna@example.com`. Дело в том, что `normalize_email` переводит в нижний регистр только часть после `@`. По стандарту почты часть до `@` может различать регистр, хотя на деле почтовые сервисы так не поступают.

Хуже того, вход тоже различает регистр. `authenticate(email="anna@example.com", …)` вернул пользователя, а `authenticate(email="ANNA@example.com", …)` с тем же паролем — `None`. Читательница, которая набрала адрес с заглавной буквы, решит, что забыла пароль.

Лечат в двух местах. В коде — приводят email к нижнему регистру при регистрации и при входе (`email.strip().lower()`, как в задаче «Регистрация читателя»). В базе — ограничение уникальности на `Lower("email")`, чтобы дубликат не прошёл, даже если где-то забыли привести регистр. Сравним обычный `unique` и такое ограничение:

```python django
from django.db import IntegrityError, models, transaction
from django.db.models.functions import Lower
from django_lab import create_tables

class Reader(models.Model):
    email = models.EmailField(unique=True)

class SafeReader(models.Model):
    email = models.EmailField()

    class Meta:
        constraints = [models.UniqueConstraint(Lower("email"), name="reader_email_ci")]

create_tables(Reader, SafeReader)
Reader.objects.create(email="Anna@example.com")
Reader.objects.create(email="anna@example.com")
print(Reader.objects.count())
SafeReader.objects.create(email="Anna@example.com")
try:
    with transaction.atomic():
        SafeReader.objects.create(email="anna@example.com")
except IntegrityError as error:
    print("IntegrityError:", error)
print(SafeReader.objects.count())
```

Обычный `unique` пропустил обе записи, а ограничение на `Lower("email")` отказало второй: база сравнивает адреса уже в нижнем регистре. `transaction.atomic()` вокруг попытки нужен, чтобы ошибка не сломала остальную работу с базой в этом блоке (глава 11).

## Своя модель в админке
Админка из главы 12 со своей моделью тоже требует внимания. Стандартный `UserAdmin` написан под стандартного пользователя и упоминает `username` в нескольких местах. Если зарегистрировать нашу модель с ним как есть, `manage.py check` остановит проект:

```text
<class 'django.contrib.auth.admin.UserAdmin'>: (admin.E033) The value of 'ordering[0]' refers to 'username', which is not a field of 'accounts.User'.
```

Исправить одну сортировку мало. Проверка пройдёт, но страница пользователя и форма добавления упадут с `FieldError: Unknown field(s) (username) specified for User`: поле `username` записано ещё и в наборах полей. Рабочий вариант переопределяет все места, где оно встречается:

```python static
# accounts/admin.py
from django.contrib import admin
from django.contrib.auth.admin import UserAdmin

from .models import User


@admin.register(User)
class LibraryUserAdmin(UserAdmin):
    ordering = ["email"]
    list_display = ["email", "first_name", "last_name", "is_staff"]
    search_fields = ["email", "first_name", "last_name"]
    fieldsets = [
        (None, {"fields": ["email", "password"]}),
        ("Личные данные", {"fields": ["first_name", "last_name"]}),
        ("Права", {"fields": ["is_active", "is_staff", "is_superuser", "groups", "user_permissions"]}),
        ("Даты", {"fields": ["last_login", "date_joined"]}),
    ]
    add_fieldsets = [
        (None, {"classes": ["wide"], "fields": ["email", "password1", "password2"]}),
    ]
```

Мы проверили этот класс на проекте: список, страница пользователя и форма добавления открываются, а читательница, добавленная через форму, получает хеш `pbkdf2_sha256` и входит с заданным паролем. Адрес `Vika@Example.COM` при сохранении превратился в `Vika@example.com`: модель сама нормализует email, но, как мы видели выше, только домен.

## Если проект уже запущен: профиль
Когда менять модель пользователя поздно, дополнительные поля кладут в отдельную модель — профиль, связанный с пользователем один к одному:

```python django
from django.conf import settings
from django.contrib.auth.models import User
from django.db import models
from django_lab import create_tables

class Profile(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="profile")
    phone = models.CharField(max_length=20, blank=True)

create_tables(Profile)
anna = User.objects.create_user("anna")
try:
    print(anna.profile.phone)
except Profile.DoesNotExist as error:
    print("Ошибка:", error)

Profile.objects.create(user=anna, phone="+7 900 000-00-00")
anna = User.objects.select_related("profile").get(username="anna")
print(anna.profile.phone)
```

У профиля две цены. Первая — у старых пользователей профиля может не быть, и `user.profile` бросит исключение; профиль создают при регистрации или в обработчике сигнала `post_save` и не забывают про тех, кто зарегистрировался раньше. Вторая — лишний запрос или `select_related("profile")` там, где нужны поля профиля. Номер телефона в примере придуман.

```vs
python: |
  # static
  class User(AbstractUser):
      username = None
      email = models.EmailField(unique=True)
      USERNAME_FIELD = "email"
js: |
  // Prisma: модель пользователя целиком ваша с первого дня
  model User {
    id       Int    @id @default(autoincrement())
    email    String @unique
    password String
  }
note: |
  В Node таблица пользователей всегда своя. В Django готовый User удобен, но
  на нём завязаны админка, права и чужие приложения. Через AUTH_USER_MODEL вы
  подменяете его своим, и всё это продолжает работать — если сделать это до
  первой миграции.
```

## Частые ошибки
- **`from django.contrib.auth.models import User` в проекте со своей моделью.** Это стандартная модель, а не ваша: `User.objects` упадёт с `AttributeError: Manager isn't available; 'auth.User' has been swapped for 'accounts.User'`.
- **`ForeignKey(User)` вместо `settings.AUTH_USER_MODEL`.** Приложение перестанет работать в проекте с другой моделью пользователя.
- **`AUTH_USER_MODEL` после первого `migrate`.** `InconsistentMigrationHistory` и ручной переезд данных.
- **Забыли свой менеджер.** `create_user` и `createsuperuser` требуют `username`, которого нет.
- **Поле входа в `REQUIRED_FIELDS`.** Ошибка `auth.E002`, проект не запускается.
- **`unique=True` и спокойствие.** `Anna@example.com` и `anna@example.com` — два разных пользователя, пока email не приведён к нижнему регистру или нет ограничения на `Lower`.

:::think Если своя модель лучше, почему Django до сих пор создаёт проекты со стандартной?
Из-за совместимости. На `auth.User` построены миллионы проектов и сторонних приложений, и смена поведения по умолчанию сломала бы их все. К тому же маленькому проекту стандартной модели часто хватает навсегда. Поэтому Django выбрал совет вместо принуждения: документация рекомендует заводить свою модель в каждом новом проекте. Самая дешёвая версия совета — пустой класс `User(AbstractUser)`. Сегодня он ничем не отличается от стандартного, но превращает будущую болезненную замену в обычную миграцию.
:::

```exercise
id: quiz-user-model
type: quiz
prompt: Как правильно ссылаться на модель пользователя в проекте со своим User? Выберите все верные варианты.
options:
  - "В ForeignKey модели — settings.AUTH_USER_MODEL"
  - "В функциях и view — get_user_model()"
  - "Везде — from django.contrib.auth.models import User"
  - "Свой User можно спокойно подключить через год работы проекта"
answer: [0, 1]
explain: |
  `django.contrib.auth.models.User` — это стандартная модель, а не ваша.
  `settings.AUTH_USER_MODEL` (строка) и `get_user_model()` (класс) всегда
  указывают на ту, что выбрана в настройках. Менять её на живом проекте —
  долгая ручная миграция.
```

```exercise
id: email-login
type: code
title: Вход по email
django: true
prompt: |
  Со стандартным `User` вход по email можно сделать своей функцией (в проекте
  её оформили бы как «бэкенд аутентификации»). Напишите
  `authenticate_by_email(email, password)`:

  - ищет пользователя по email без учёта регистра и пробелов по краям
    (`email__iexact`);
  - возвращает пользователя, если пароль подходит и `is_active` — истина;
  - иначе возвращает `None`.
starter: |
  from django.contrib.auth.models import User

  def authenticate_by_email(email, password):
      return User.objects.filter(email=email).first()
solution: |
  from django.contrib.auth.models import User

  def authenticate_by_email(email, password):
      user = User.objects.filter(email__iexact=email.strip()).first()
      if user is None:
          User().set_password(password)  # тратим столько же времени, как при проверке
          return None
      if not user.check_password(password) or not user.is_active:
          return None
      return user
check: |
  from django.contrib.auth.models import User

  User.objects.all().delete()
  anna = User.objects.create_user("anna", email="anna@example.com", password="library-2026")
  User.objects.create_user("vika", email="vika@example.com", password="library-2026", is_active=False)

  r = authenticate_by_email("  ANNA@example.com ", "library-2026")
  assert r == anna, f"Email без учёта регистра и пробелов: ожидали anna, получили {r!r}"
  r = authenticate_by_email("anna@example.com", "неверный")
  assert r is None, f"Неверный пароль: ожидали None, получили {r!r}"
  r = authenticate_by_email("vika@example.com", "library-2026")
  assert r is None, f"Заблокированный пользователь (is_active=False): ожидали None, получили {r!r}"
  r = authenticate_by_email("nobody@example.com", "library-2026")
  assert r is None, f"Неизвестный email: ожидали None, получили {r!r}"
hints:
  - "Ищите через `User.objects.filter(email__iexact=email.strip()).first()`."
  - "Дальше две проверки: `user.check_password(password)` и `user.is_active`."
  - "`if user is None or not user.check_password(password) or not user.is_active: return None`, иначе `return user`."
explain: |
  `iexact` сравнивает без учёта регистра, `check_password` проверяет хеш. В
  эталоне есть приём из встроенного `ModelBackend`: для несуществующего email
  всё равно считается хеш, чтобы по времени ответа нельзя было узнать, есть ли
  такой пользователь.
```

```exercise
id: predict-normalize-email
type: predict
django: true
prompt: Что напечатает этот код?
code: |
  from django.contrib.auth.models import BaseUserManager

  print(BaseUserManager.normalize_email("Anna@Example.COM"))
  print(BaseUserManager.normalize_email(" anna@EXAMPLE.com "))
  print(BaseUserManager.normalize_email("Anna@Example.COM") == BaseUserManager.normalize_email("anna@example.com"))
answer: |
  Anna@example.com
  anna@example.com
  False
explain: |
  `normalize_email` обрезает пробелы по краям и переводит в нижний регистр
  только домен, часть после `@`. Имя ящика остаётся как есть, поэтому
  `Anna@example.com` и `anna@example.com` для Django — разные адреса.
  Чтобы они не стали двумя читателями, email приводят к нижнему регистру
  целиком (`.lower()`) или ставят ограничение на `Lower("email")`.
```

## Итог
- Свой `User` — от `AbstractUser` (всё стандартное + ваше) или `AbstractBaseUser` (всё сами).
- `AUTH_USER_MODEL = "accounts.User"`, `USERNAME_FIELD = "email"`, свой менеджер с `create_user`.
- В моделях — `settings.AUTH_USER_MODEL`, в коде — `get_user_model()`.
- Решайте до первой миграции: потом `InconsistentMigrationHistory` и ручной переезд. Страховка — пустой `class User(AbstractUser): pass`.
- `normalize_email` не трогает регистр имени ящика: приводите email к нижнему регистру и ставьте ограничение на `Lower("email")`.
- Если поздно — профиль `OneToOneField` с дополнительными полями.

# Вход по коду из письма {#login-code}

## Зачем это
Многие сервисы входят без пароля: вводите email, получаете код из шести цифр, вводите его. Паролей, которые можно украсть или забыть, нет вовсе.

Но у этой схемы есть подвох: код короткий. Шесть цифр — это миллион вариантов, а миллион компьютер перебирает за доли секунды. Поэтому безопасность входа по коду держится не на самом коде, а на правилах вокруг него: сколько код живёт, сколько попыток даёт, как часто выдаётся и как хранится. В этом уроке посчитаем, сколько стоит угадать код при разных правилах, и соберём схему, в которой каждое правило закрывает конкретную атаку.

## Пример руками: сколько стоит угадать код
Злоумышленник знает email читательницы и хочет войти вместо неё. Писем он не видит, поэтому может только угадывать.

Одна попытка — шанс 1 к 1 000 000. Если после пяти неверных попыток код сгорает, у него 5 шансов из миллиона, то есть 1 к 200 000. Кажется, надёжно.

Но ничто не мешает ему запросить новый код и потратить ещё пять попыток. Если сервер выдаёт новый код раз в минуту, за сутки набирается 1440 кодов. Для маленьких вероятностей шансы можно просто сложить: 1440 × 5 / 1 000 000 ≈ 0,0072, то есть 0,7% за сутки. Уже не так спокойно.

Для больших чисел сложение врёт: за 30 дней оно даёт 21,6%, а на самом деле меньше, потому что угадать дважды нельзя. Точный способ — через обратное событие: шанс не угадать ни на одном коде равен (1 − 5/1 000 000) в степени «число кодов», а шанс угадать — единица минус это число. Посчитаем:

```python
p_code = 5 / 1_000_000          # 5 попыток на один код
per_day = 24 * 60               # новый код каждую минуту
for days in [1, 7, 30]:
    tries = per_day * days
    p = 1 - (1 - p_code) ** tries
    print(f"{days:>2} дн.: кодов {tries:>6}, шанс угадать {p:.1%}")
```

Почти один шанс из пяти за месяц — это уже не защита. Вывод: ограничения на один код мало, нужно ограничивать и число кодов для одного email. Если выдавать не больше 10 кодов в сутки, у злоумышленника будет 50 попыток в день вместо 7200, а шанс за месяц упадёт примерно до 0,15%. Поменяйте в блоке `per_day` на 10, а формат `.1%` на `.2%`, и проверьте.

## Как это устроено
Схема общая для любого фреймворка:

1. Пользователь вводит email. Сервер создаёт случайный код, **хранит его хеш** и время создания, а сам код отправляет письмом (письма уходят в фоне — глава 15).
2. Пользователь вводит код. Сервер берёт последний неиспользованный код для этого email и проверяет: не истёк ли, не исчерпаны ли попытки, совпадает ли хеш.
3. Совпал — код помечается использованным, пользователь входит (`login(request, user)`).

Шесть цифр — всего миллион вариантов, поэтому защита держится на ограничениях:

- **срок жизни** — 10 минут;
- **попытки** — 5 на код, потом код сгорает: шанс угадать — 1 к 200 000;
- **частота** — новый код не чаще раза в минуту на email, и не больше нескольких десятков в сутки;
- **хеш, а не код** — утечка базы не даёт готовых кодов. Хешируем с `SECRET_KEY` (HMAC), иначе миллион вариантов перебирается мгновенно;
- **сравнение за постоянное время** — `hmac.compare_digest`, чтобы по времени ответа нельзя было угадывать код по цифре.

```python django
import hashlib
import hmac
import secrets
from django.conf import settings

def generate_code():
    return f"{secrets.randbelow(1_000_000):06d}"

def hash_code(code):
    return hmac.new(settings.SECRET_KEY.encode(), code.encode(), hashlib.sha256).hexdigest()

code = generate_code()
print(len(code), code.isdigit())
print(hash_code("123456")[:16], "...")
print(hmac.compare_digest(hash_code("123456"), hash_code("123456")))
```

`secrets` — модуль для криптографически стойких случайных чисел. Обычный `random` для кодов и токенов не годится: его последовательность можно предсказать.

Модель кода:

```python static
class LoginCode(models.Model):
    email = models.EmailField()
    code_hash = models.CharField(max_length=64)
    created_at = models.DateTimeField()
    attempts = models.PositiveSmallIntegerField(default=0)
    used_at = models.DateTimeField(null=True, blank=True)
```

Каждое поле работает на одно правило из списка: `code_hash` — на хранение без открытого кода, `created_at` — на срок жизни и частоту выдачи, `attempts` — на число попыток, `used_at` — на одноразовость. Пользователя здесь нет, только email: код можно выдать и тому, кто ещё не зарегистрирован, и тогда первый вход заодно создаёт читателя.

Время `now` в задачах передаётся параметром: так функцию легко проверить на «прошло 11 минут», не дожидаясь их.

## Почему в базе хеш кода
Представим, что база утекла, а коды в ней захешированы простым SHA-256, без ключа. Злоумышленник видит хеш свежего кода и перебирает все миллион вариантов:

```python
import hashlib
import time

leaked = hashlib.sha256(b"731905").hexdigest()  # так код хранить нельзя
start = time.perf_counter()
for n in range(1_000_000):
    code = f"{n:06d}"
    if hashlib.sha256(code.encode()).hexdigest() == leaked:
        break
elapsed = time.perf_counter() - start
print("Код:", code, "попыток:", n + 1)
print(f"Секунд: {elapsed:.2f}")
```

В тренажёре перебор занял около 0,7 секунды, на обычном CPython — около 0,4. Код ещё жив, и злоумышленник входит. Простой хеш для кода бесполезен: вариантов слишком мало.

HMAC с `SECRET_KEY` меняет картину. Чтобы проверить даже один вариант, нужен секретный ключ проекта, а он лежит не в базе, а в настройках сервера. Утекла только база — перебирать нечем. Утекло всё сразу — у кода остаётся союзник, которого нет у пароля: время. Через десять минут код сгорает, и его хеш уже ничего не стоит.

## Сравнение за постоянное время
Представьте кодовый замок, который тихо щёлкает на каждой верной цифре. Подобрать к нему шесть цифр можно за 60 попыток: по десять на каждую позицию, прислушиваясь к щелчку. Без щелчков нужно перебирать миллион.

Обычное сравнение строк через `==` — такой замок. Оно останавливается на первом несовпавшем символе, поэтому строка с тремя верными первыми символами сравнивается чуть дольше, чем с одним. По сети разница — наносекунды, утонувшие в шуме, но статистика по тысячам запросов способна её вытащить. `hmac.compare_digest` всегда сравнивает строки до конца и тратит одинаковое время. Исправление ничего не стоит, поэтому правило простое: секреты сравнивают только через `compare_digest`.

В нашей схеме сравниваются HMAC-хеши, а не сами коды. Одна изменённая цифра кода меняет весь хеш, так что щелчки по цифрам кода злоумышленнику и так недоступны. `compare_digest` здесь — второй слой защиты, и он должен быть: такие слои спасают, когда первый однажды убирают при переделке кода.

## secrets, а не random
В главе «Ошибки и модули» мы уже разделили два модуля: `random` — для игр и тестов, `secrets` — для всего, что защищает доступ. Посмотрим, почему разница важна именно для кодов:

```python
import random
import secrets

random.seed(2026)
print([f"{random.randrange(1_000_000):06d}" for _ in range(3)])
random.seed(2026)
print([f"{random.randrange(1_000_000):06d}" for _ in range(3)])
print(f"{secrets.randbelow(1_000_000):06d}")
```

Первые две строки совпадают: `random` — это формула, и одинаковое начальное состояние даёт одинаковые «случайные» коды. На сервере никто не вызывает `seed`, но состояние можно восстановить снаружи. По достаточно длинной серии выданных чисел внутреннее состояние `random` вычисляется (для 32-битных чисел хватает 624 подряд). Если коды выдаёт `random`, злоумышленник запрашивает много кодов на свои адреса, восстанавливает состояние и предсказывает следующие коды — уже для чужих адресов. `secrets` берёт случайность у операционной системы, и предсказать её по прошлым значениям нельзя.

## Ограничения частоты: по email и по адресу
Лимит по email защищает одного читателя. Но злоумышленник может действовать вширь: запросить коды для тысяч разных адресов, по одному на каждый. Лимит по email этому не мешает, ведь каждый адрес встречается один раз. А вред есть: люди получают непрошеные письма, почтовый сервис списывает деньги, а домен библиотеки попадает в спам-фильтры. Поэтому нужен второй лимит, по IP-адресу клиента: сколько кодов можно запросить с одного адреса за час.

Здесь есть ловушка выкладки. Если Django стоит за nginx, `request.META["REMOTE_ADDR"]` — это адрес самого nginx, одинаковый для всех. Настоящий адрес клиента приходит в заголовке, который ставит nginx (`X-Real-IP` или `X-Forwarded-For`). Доверять такому заголовку можно, только если его ставит ваш прокси: клиент может прислать его и сам, с любым значением.

На превышение лимита отвечают кодом 429 Too Many Requests и заголовком `Retry-After`: через сколько секунд можно попробовать снова. Как устроены счётчики лимитов, почему их держат в Redis и как не ошибиться при нескольких серверах, разобрано в главе «Ограничение нагрузки» курса «Высокие нагрузки». Её босс — как раз лимитер кодов для входа по email и по IP.

```vs
python: |
  # static
  code = f"{secrets.randbelow(1_000_000):06d}"
  ok = hmac.compare_digest(stored_hash, hash_code(entered))
js: |
  import { randomInt, timingSafeEqual } from "node:crypto";

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const ok = timingSafeEqual(Buffer.from(storedHash), Buffer.from(hashCode(entered)));
note: |
  Инструменты совпадают один в один: secrets ≈ crypto.randomInt, hmac.compare_digest ≈
  crypto.timingSafeEqual. Math.random() и random — для симуляций и тестов, не для
  секретов.
```

:::trap Ловушка: «нет такого email»
Отвечайте одинаково, есть ли email в базе или нет («Если такой адрес есть, мы отправили код»). Иначе форма входа превращается в способ проверить, кто зарегистрирован в вашем сервисе.
:::

## Частые ошибки
- **Код из `random`.** Последовательность можно восстановить и предсказать; только `secrets`.
- **Код в базе открытым текстом или простым SHA-256.** Миллион вариантов перебирается меньше чем за секунду.
- **Нет счётчика попыток на код.** Тогда пять попыток превращаются в миллион.
- **Код не помечается использованным.** Подсмотренным кодом войдут второй раз.
- **Срок жизни «сутки».** Чем дольше код жив, тем дольше его можно угадывать и тем ценнее утёкший хеш.
- **Лимит только по email или только по IP.** Первый не видит атаку вширь, второй — атаку с тысячи адресов на одного читателя.
- **Сравнение через `==`.** Подсказка по времени ответа.
- **Разные ответы для известного и неизвестного email.** Форма входа выдаёт список читателей.

:::think Почему код из шести цифр безопасен, а пароль из шести цифр — нет?
Код живёт десять минут, даёт пять попыток и сгорает, а следующий снова случаен и никому не известен. Все его попытки идут через сервер, который считает и ограничивает их. Пароль из шести цифр живёт годами, его придумал человек (часто это дата рождения), он повторяется на других сайтах. И главное: после утечки базы хеш пароля перебирают у себя, без сервера и без лимитов, а миллион вариантов даже для PBKDF2 — пара дней на одном ядре. Сила кода — в правилах на сервере, и работают они только пока перебор идёт через сервер.
:::

```exercise
id: request-code
type: code
title: Выдать код
django: true
prompt: |
  Напишите `request_code(email, now)`:

  - email обрезается от пробелов и переводится в нижний регистр;
  - если для этого email уже есть код, созданный меньше чем `RESEND_DELAY`
    назад, — бросьте `TooManyRequests`;
  - иначе создайте код `generate_code()`, сохраните в `LoginCode` его хеш
    (`hash_code(code)`) и `created_at=now` и верните сам код (в проекте его
    отправили бы письмом).
starter: |
  import hashlib
  import hmac
  import secrets
  from datetime import timedelta
  from django.conf import settings
  from django.db import models
  from django_lab import create_tables

  class LoginCode(models.Model):
      email = models.EmailField()
      code_hash = models.CharField(max_length=64)
      created_at = models.DateTimeField()
      attempts = models.PositiveSmallIntegerField(default=0)
      used_at = models.DateTimeField(null=True, blank=True)

  create_tables(LoginCode)

  RESEND_DELAY = timedelta(seconds=60)

  class TooManyRequests(Exception):
      pass

  def generate_code():
      return f"{secrets.randbelow(1_000_000):06d}"

  def hash_code(code):
      return hmac.new(settings.SECRET_KEY.encode(), code.encode(), hashlib.sha256).hexdigest()

  def request_code(email, now):
      code = generate_code()
      LoginCode.objects.create(email=email, code_hash=code, created_at=now)
      return code
solution: |
  import hashlib
  import hmac
  import secrets
  from datetime import timedelta
  from django.conf import settings
  from django.db import models
  from django_lab import create_tables

  class LoginCode(models.Model):
      email = models.EmailField()
      code_hash = models.CharField(max_length=64)
      created_at = models.DateTimeField()
      attempts = models.PositiveSmallIntegerField(default=0)
      used_at = models.DateTimeField(null=True, blank=True)

  create_tables(LoginCode)

  RESEND_DELAY = timedelta(seconds=60)

  class TooManyRequests(Exception):
      pass

  def generate_code():
      return f"{secrets.randbelow(1_000_000):06d}"

  def hash_code(code):
      return hmac.new(settings.SECRET_KEY.encode(), code.encode(), hashlib.sha256).hexdigest()

  def request_code(email, now):
      email = email.strip().lower()
      last = LoginCode.objects.filter(email=email).order_by("-created_at").first()
      if last is not None and now - last.created_at < RESEND_DELAY:
          raise TooManyRequests("Новый код можно получить через минуту")
      code = generate_code()
      LoginCode.objects.create(email=email, code_hash=hash_code(code), created_at=now)
      return code
check: |
  from datetime import datetime, timedelta, UTC

  LoginCode.objects.all().delete()
  t0 = datetime(2026, 12, 1, 10, 0, tzinfo=UTC)
  code = request_code("  Anna@Example.com ", t0)
  assert isinstance(code, str) and len(code) == 6 and code.isdigit(), f"Код — строка из 6 цифр, получили {code!r}"
  row = LoginCode.objects.get()
  assert row.email == "anna@example.com", f"Email должен быть очищен: ожидали 'anna@example.com', получили {row.email!r}"
  assert row.code_hash != code, "В базе лежит сам код — храните hash_code(code)"
  assert row.code_hash == hash_code(code), "В поле code_hash должен быть hash_code(code)"
  assert row.created_at == t0, f"created_at должен быть now, получили {row.created_at!r}"

  try:
      request_code("anna@example.com", t0 + timedelta(seconds=30))
  except TooManyRequests:
      pass
  else:
      raise AssertionError("Через 30 секунд второй код выдавать нельзя: ожидали TooManyRequests")
  assert LoginCode.objects.count() == 1, "При отказе новый код не должен сохраняться"

  request_code("boris@example.com", t0 + timedelta(seconds=30))
  second = request_code("ANNA@example.com", t0 + timedelta(seconds=61))
  assert len(second) == 6, "Через 61 секунду новый код выдаётся"
  assert LoginCode.objects.filter(email="anna@example.com").count() == 2, "У anna должно быть 2 кода"
hints:
  - "Нормализуйте email, найдите последний код для него: `LoginCode.objects.filter(email=email).order_by(\"-created_at\").first()`."
  - "Разница времён — это `timedelta`: `now - last.created_at < RESEND_DELAY` значит «слишком рано»."
  - "Если рано — `raise TooManyRequests(...)`. Иначе `code = generate_code()`, `LoginCode.objects.create(email=email, code_hash=hash_code(code), created_at=now)`, `return code`."
explain: |
  Ограничение частоты защищает и почтовый ящик пользователя от спама, и вас от
  перебора: на каждый код всего пять попыток, а новые коды не раздаются без
  паузы. В базе остаётся только HMAC от кода.
```

```exercise
id: verify-code
type: fill
title: Проверить код
django: true
prompt: |
  Заполните пропуски в `verify_code(email, code, now)`. Функция возвращает
  `True`, только если последний неиспользованный код для email не истёк
  (`CODE_TTL`), попытки не исчерпаны (`MAX_ATTEMPTS`) и хеш совпал. Неверный
  код увеличивает счётчик попыток, верный — помечается использованным.
starter: |
  import hashlib
  import hmac
  from datetime import timedelta
  from django.conf import settings
  from django.db import models
  from django_lab import create_tables

  class LoginCode(models.Model):
      email = models.EmailField()
      code_hash = models.CharField(max_length=64)
      created_at = models.DateTimeField()
      attempts = models.PositiveSmallIntegerField(default=0)
      used_at = models.DateTimeField(null=True, blank=True)

  create_tables(LoginCode)

  CODE_TTL = timedelta(minutes=10)
  MAX_ATTEMPTS = 5

  def hash_code(code):
      return hmac.new(settings.SECRET_KEY.encode(), code.encode(), hashlib.sha256).hexdigest()

  def save_code(email, code, now):
      LoginCode.objects.create(email=email, code_hash=hash_code(code), created_at=now)

  def verify_code(email, code, now):
      email = email.strip().lower()
      login_code = (
          LoginCode.objects.filter(email=email, used_at__isnull=___)
          .order_by("-created_at")
          .first()
      )
      if login_code is None:
          return False
      if now - login_code.created_at > ___:
          return False
      if login_code.attempts >= ___:
          return False
      if not hmac.___(login_code.code_hash, hash_code(code)):
          login_code.attempts += 1
          login_code.save()
          return False
      login_code.used_at = ___
      login_code.save()
      return True
solution: |
  import hashlib
  import hmac
  from datetime import timedelta
  from django.conf import settings
  from django.db import models
  from django_lab import create_tables

  class LoginCode(models.Model):
      email = models.EmailField()
      code_hash = models.CharField(max_length=64)
      created_at = models.DateTimeField()
      attempts = models.PositiveSmallIntegerField(default=0)
      used_at = models.DateTimeField(null=True, blank=True)

  create_tables(LoginCode)

  CODE_TTL = timedelta(minutes=10)
  MAX_ATTEMPTS = 5

  def hash_code(code):
      return hmac.new(settings.SECRET_KEY.encode(), code.encode(), hashlib.sha256).hexdigest()

  def save_code(email, code, now):
      LoginCode.objects.create(email=email, code_hash=hash_code(code), created_at=now)

  def verify_code(email, code, now):
      email = email.strip().lower()
      login_code = (
          LoginCode.objects.filter(email=email, used_at__isnull=True)
          .order_by("-created_at")
          .first()
      )
      if login_code is None:
          return False
      if now - login_code.created_at > CODE_TTL:
          return False
      if login_code.attempts >= MAX_ATTEMPTS:
          return False
      if not hmac.compare_digest(login_code.code_hash, hash_code(code)):
          login_code.attempts += 1
          login_code.save()
          return False
      login_code.used_at = now
      login_code.save()
      return True
check: |
  from datetime import datetime, timedelta, UTC

  LoginCode.objects.all().delete()
  t0 = datetime(2026, 12, 1, 10, 0, tzinfo=UTC)
  minute = timedelta(minutes=1)

  save_code("anna@example.com", "123456", t0)
  assert verify_code(" Anna@Example.com", "123456", t0 + minute) is True, "Верный код через минуту должен подойти"
  assert verify_code("anna@example.com", "123456", t0 + 2 * minute) is False, "Код одноразовый: второй раз он не должен подойти"
  assert LoginCode.objects.get().used_at == t0 + minute, "У использованного кода used_at должен быть равен now"

  save_code("boris@example.com", "222222", t0)
  for attempt in range(5):
      assert verify_code("boris@example.com", "000000", t0 + minute) is False, "Неверный код должен давать False"
  assert LoginCode.objects.get(email="boris@example.com").attempts == 5, "Каждая неверная попытка увеличивает attempts"
  assert verify_code("boris@example.com", "222222", t0 + minute) is False, "После 5 неверных попыток даже верный код не подходит"

  save_code("vika@example.com", "333333", t0)
  assert verify_code("vika@example.com", "333333", t0 + 11 * minute) is False, "Через 11 минут код истёк"
  assert verify_code("vika@example.com", "333333", t0 + 9 * minute) is True, "Через 9 минут код ещё действует"
  assert verify_code("nobody@example.com", "123456", t0) is False, "Для email без кодов — False"
hints:
  - "Неиспользованный код — тот, у которого `used_at` пуст. Срок и лимит попыток — константы в начале кода."
  - "Пропуски по порядку: `True`, `CODE_TTL`, `MAX_ATTEMPTS`, функция сравнения за постоянное время из модуля `hmac`, текущее время."
  - "`used_at__isnull=True`, `> CODE_TTL`, `>= MAX_ATTEMPTS`, `hmac.compare_digest(...)`, `login_code.used_at = now`."
explain: |
  Каждая проверка закрывает свою дыру: срок жизни — старые коды из почты,
  счётчик — перебор, `used_at` — повторное использование. Неверная попытка
  сохраняется в базе, поэтому лимит работает и между запросами.
```

```exercise
id: quiz-code-limits
type: quiz
prompt: |
  Злоумышленник знает email читательницы. Раз в минуту он запрашивает новый
  код и тратит на него все 5 попыток. Какое правило остановит его надёжнее всего?
options:
  - "Увеличить срок жизни кода до часа"
  - "Ограничить число кодов для одного email, например 10 в сутки"
  - "Сравнивать коды через hmac.compare_digest"
  - "Хранить в базе хеш кода, а не сам код"
answer: 1
explain: |
  Срок жизни тут не поможет, злоумышленник и так тратит попытки за минуту.
  `compare_digest` и хеш защищают от других атак: подсказки по времени ответа
  и утечки базы. Перебор через сервер останавливает лимит на число кодов:
  с 10 кодами в сутки у него 50 попыток в день вместо 7200, и шанс угадать
  за месяц падает с 19% до 0,15%.
```

## Итог
- Код — `secrets`, в базе — HMAC от кода, сравнение — `hmac.compare_digest`.
- Ограничения: срок жизни, число попыток на код, частота и суточный лимит выдачи, одноразовость.
- Лимиты и по email, и по IP; за nginx настоящий IP — в заголовке от вашего прокси.
- Ответ формы не должен выдавать, есть ли такой email.
- `now` параметром — функции со временем легко тестировать.

# Права и проверки доступа {#permissions}

## Зачем это
Брать книги может любой вошедший читатель, а смотреть статистику и принимать книги назад — только библиотекари. Это нужно проверять на сервере в каждом запросе.

До сих пор глава отвечала на вопрос «кто вы»: пароль, сессия, код из письма. Этот урок — про второй вопрос: «что вам можно». Его легко недооценить. Большинство громких утечек случается не из-за взломанного шифрования, а из-за одной забытой проверки: API честно отдаёт чужие данные, потому что никто не спросил, чьи они.

## Пример руками: кто что может в библиотеке
Прежде чем писать код, полезно расписать права таблицей. Вот она для «Библиотеки»:

| Действие | Аноним | Читатель | Библиотекарь | Администратор |
|---|---|---|---|---|
| смотреть каталог | да | да | да | да |
| взять книгу | нет, 401 | да | да | да |
| смотреть свои выдачи | нет, 401 | да | да | да |
| смотреть чужую выдачу | нет, 401 | нет, 404 | да | да |
| смотреть статистику | нет, 401 | нет, 403 | да | да |
| менять каталог в админке | нет | нет | если дано право | да |

В клетках «нет» стоят три разных ответа, и у каждого свой смысл. **401** — «я не знаю, кто вы, войдите». **403** — «я знаю, кто вы, и вам сюда нельзя». **404** — «такого нет»: так отвечают, когда даже сам факт существования чужой выдачи раскрывать не стоит. Почему, разберём ниже.

## Как это устроено
Уровни доступа в Django:

- `is_authenticated` — вошёл ли вообще;
- `is_active` — не заблокирован ли (заблокированный войти не может);
- `is_staff` — сотрудник: пускают в админку;
- `is_superuser` — все права без исключений;
- **права** (permissions) — для каждой модели Django создаёт `add_`, `change_`, `delete_`, `view_`: `user.has_perm("library.change_book")`. Права раздают пользователям или группам («Библиотекари»).

```python django
from django.contrib.auth.models import User

reader = User.objects.create_user("anna")
librarian = User.objects.create_user("olga", is_staff=True)
admin = User.objects.create_superuser("admin", "admin@example.com", "x")

for user in [reader, librarian, admin]:
    print(user.username, user.is_staff, user.is_superuser, user.has_perm("library.change_book"))
```

У сотрудника `is_staff` ещё нет права менять книги: его выдают отдельно. Суперпользователю можно всё.

Проверки удобно делить на два этажа. Первый — «можно ли вообще вызывать этот адрес»: решается до работы функции декоратором `@login_required`, параметром `auth=` в Ninja или проверкой `is_staff`. Второй — «можно ли трогать именно этот объект»: решается внутри, условием в запросе к базе. Первый этаж не пускает анонимов и чужие роли, второй прячет чужие данные. Дыры появляются там, где есть только первый.

Как раздавать права группам и почему Django кеширует их внутри объекта пользователя, подробно разобрано в главе «Админка». Здесь важна одна ловушка `has_perm`: строка права пишется как `приложение.действие_модель`, и опечатку Django не замечает.

```python django
from django.contrib.auth.models import User

admin = User.objects.create_superuser("admin", "admin@example.com", "x")
olga = User.objects.create_user("olga", is_staff=True)
print(admin.has_perm("library.change_book"), admin.has_perm("опечатка"))
print(olga.has_perm("library.change_book"), olga.has_perm("опечатка"))
```

Суперпользователю `has_perm` отвечает `True` на любую строку, даже на бессмыслицу. Отсюда коварная ошибка: вы проверяете страницу под администратором, всё работает, а у библиотекаря с выданным правом страница закрыта, потому что в коде написано `change_books` вместо `change_book`. Проверяйте права под обычным пользователем, которому право выдано явно.

## Для HTML-страниц: login_required
Для обычных HTML-страниц есть декоратор `@login_required`: аноним перенаправляется на страницу входа.

```python django
from django.contrib.auth.decorators import login_required
from django.contrib.auth.models import User
from django.http import HttpResponse
from django.urls import path
from django_lab import client

@login_required
def my_loans_page(request):
    return HttpResponse(f"Выдачи читателя {request.user.username}")

c = client([path("my/loans/", my_loans_page)])
r = c.get("/my/loans/")
print(r.status_code, r["Location"])

c.force_login(User.objects.create_user("anna"))
print(c.get("/my/loans/").content.decode())
```

В адресе перенаправления есть `?next=/my/loans/`: после входа страница входа вернёт читателя туда, куда он шёл. Адрес страницы входа задаёт настройка `LOGIN_URL`.

## Для API: 401 и 403
Для JSON API перенаправление не подходит — фронтенду нужен код: 401 («войдите»), 403 («нельзя»). В Ninja это `auth=django_auth` и проверка внутри: `if not request.user.is_staff: raise HttpError(403, "...")`. Для обычных view — свой декоратор.

```vs
python: |
  # static
  def staff_required(view):
      @wraps(view)
      def wrapper(request, *args, **kwargs):
          if not request.user.is_staff:
              return JsonResponse({"detail": "Только для сотрудников"}, status=403)
          return view(request, *args, **kwargs)
      return wrapper
js: |
  function staffRequired(req, res, next) {
    if (!req.user?.isStaff) {
      return res.status(403).json({ detail: "Только для сотрудников" });
    }
    next();
  }
  app.get("/stats", staffRequired, stats);
note: |
  В Express проверку ставят middleware в цепочку перед обработчиком. В Django
  то же делает декоратор: он оборачивает view и решает, вызывать ли её. @wraps
  сохраняет имя и описание исходной функции.
```

Фронтенд по этим кодам решает, что показать: на 401 — форму входа, на 403 — сообщение «нет доступа», и никаких повторных попыток. Поэтому путать их нельзя: 403 вместо 401 оставит анонима без формы входа, а 401 вместо 403 заставит вошедшего библиотекаря входить снова и снова.

Посмотрим все три ответа на одном адресе Ninja:

```python django
from django.contrib.auth.models import User
from django.urls import path
from ninja import NinjaAPI
from ninja.errors import HttpError
from ninja.security import django_auth
from django_lab import client

api = NinjaAPI()

@api.get("/stats", auth=django_auth)
def stats(request):
    if not request.user.is_staff:
        raise HttpError(403, "Только для сотрудников")
    return {"books": 42, "loans": 7}

guest = client([path("api/", api.urls)])
reader, librarian = client(), client()
reader.force_login(User.objects.create_user("anna"))
librarian.force_login(User.objects.create_user("olga", is_staff=True))

for name, c in [("аноним", guest), ("читатель", reader), ("библиотекарь", librarian)]:
    r = c.get("/api/stats")
    print(name, r.status_code, r.json())
```

Аноним получил 401 от `django_auth` ещё до вызова функции, с телом `{"detail": "Unauthorized"}`. Читатель прошёл первый этаж, но споткнулся о проверку `is_staff` внутри функции: 403 с нашим текстом. Библиотекарь получил данные. Строки вида `Forbidden: /api/stats`, если они появятся рядом с выводом, — это журнал Django: каждый ответ с кодом 4xx он записывает как предупреждение.

## Чужие данные: проверка владельца
Самая частая дыра в API называется IDOR (небезопасная прямая ссылка на объект): номер объекта приходит в адресе, и сервер отдаёт объект, не проверив, чей он. Номера выдач идут подряд, поэтому перебрать `/loans/1`, `/loans/2`, `/loans/3` может кто угодно. Сравним плохой и хороший вариант:

```python django
from django.contrib.auth.models import User
from django.db import models
from django.shortcuts import get_object_or_404
from ninja import NinjaAPI
from ninja.security import django_auth
from ninja.testing import TestClient
from django_lab import create_tables

class Loan(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="loans")
    book_title = models.CharField(max_length=200)

create_tables(Loan)
anna = User.objects.create_user("anna")
boris = User.objects.create_user("boris")
Loan.objects.create(user=anna, book_title="Солярис")
Loan.objects.create(user=boris, book_title="Пикник на обочине")

api = NinjaAPI()

@api.get("/loans-bad/{loan_id}", auth=django_auth)
def loan_bad(request, loan_id: int):
    loan = get_object_or_404(Loan, id=loan_id)
    return {"book": loan.book_title, "reader": loan.user.username}

@api.get("/loans/{loan_id}", auth=django_auth)
def loan_good(request, loan_id: int):
    loan = get_object_or_404(Loan, id=loan_id, user=request.user)
    return {"book": loan.book_title, "reader": loan.user.username}

client = TestClient(api)
print(client.get("/loans-bad/2", user=anna).json())
r = client.get("/loans/2", user=anna)
print(r.status_code, r.json())
print(client.get("/loans/1", user=anna).json())
print(client.get("/loans/3", user=anna).status_code)
```

Плохой адрес честно отдал Анне выдачу Бориса: Анна вошла, `auth=django_auth` доволен, а вопрос «чья это выдача» никто не задал. Хороший добавил в запрос одно условие, `user=request.user`, и чужая выдача стала для Анны неотличима от несуществующей: обе дают 404.

Почему 404, а не 403? Ответ 403 подтверждает, что выдача № 2 существует. Перебирая номера, злоумышленник узнает, сколько всего выдач и какие номера живые. 404 не говорит ничего. Так поступает, например, GitHub: чужой закрытый репозиторий для постороннего выглядит как несуществующий.

Правило на каждый день: объекты пользователя достают через пользователя. Для одного объекта — `get_object_or_404(Loan, id=loan_id, user=request.user)` или `request.user.loans.get(...)`, для списка — `Loan.objects.filter(user=request.user)`, а не `Loan.objects.all()`. Длинные случайные идентификаторы (UUID) вместо номеров подряд усложняют перебор, но проверку владельца не заменяют.

У `has_perm` есть второй аргумент — объект: `user.has_perm("library.change_loan", loan)`. Выглядит как готовая проверка «чьё это», но стандартный механизм прав Django права на отдельные объекты не хранит. Мы проверили: у библиотекаря с правом `change_loan` вызов без объекта вернул `True`, а с объектом — `False`. Суперпользователь, как всегда, получил `True`. Права на отдельные объекты дают сторонние пакеты (например, django-guardian), но для правила «своё можно, чужое нельзя» они не нужны: хватает условия в запросе.

## Блокировка действует сразу
В первом уроке мы обещали проверить, что будет с уже открытой сессией заблокированного пользователя. Проверяем:

```python django
from django.contrib.auth.models import User
from django.http import JsonResponse
from django.urls import path
from django_lab import client

def me_view(request):
    if not request.user.is_authenticated:
        return JsonResponse({"detail": "Нужно войти"}, status=401)
    return JsonResponse({"username": request.user.username})

anna = User.objects.create_user("anna", password="library-2026")
c = client([path("me/", me_view)])
c.login(username="anna", password="library-2026")
print("вошла:", c.get("/me/").status_code)

anna.is_active = False
anna.save()
print("заблокирована:", c.get("/me/").status_code)

anna.is_active = True
anna.save()
print("разблокирована:", c.get("/me/").status_code)
```

На каждом запросе Django по номеру из сессии загружает пользователя и проверяет `is_active`. Заблокированный тут же становится анонимом, хотя cookie у него прежняя. Сессию при этом никто не удалял, поэтому разблокировка возвращает доступ без повторного входа.

:::trap Ловушка: спрятать кнопку — не защита
Если кнопка «Статистика» скрыта на фронтенде, адрес `/api/stats` всё равно доступен любому, кто знает его или посмотрит в DevTools. Права проверяет только сервер — в каждом запросе.
:::

## Частые ошибки
- **Скрыть кнопку и считать, что закрыто.** Адрес виден в DevTools.
- **`Loan.objects.get(id=loan_id)` без владельца.** Любой вошедший читает чужое; добавьте `user=request.user`.
- **Проверка в списке, но не в деталях.** `/loans/` фильтрует по читателю, а `/loans/7` и `/loans/7/return` — нет. Проверка нужна в каждом адресе.
- **`is_staff` как пропуск ко всему.** Сотрудник — не значит «может всё»; для конкретных действий проверяйте `has_perm`.
- **Проверять права только под администратором.** Суперпользователю `has_perm` разрешает даже опечатку.
- **401 и 403 перепутаны.** Фронтенд покажет форму входа вошедшему или не покажет анониму.

:::think Почему проверка владельца должна стоять в запросе к базе, а не после него?
Вариант «достать выдачу по номеру, потом сравнить `loan.user` с `request.user`» тоже работает, но хрупок: при каждом новом адресе проверку нужно не забыть написать отдельной строкой, и однажды её забудут. Когда условие `user=request.user` стоит в самом запросе, чужой объект просто не загружается, и забыть проверку негде. К тому же такой запрос одинаково отвечает на чужую и несуществующую выдачу: 404 в обоих случаях получается сам. Ещё удобнее — завести одну функцию вроде `get_my_loan(request, loan_id)` и пользоваться ею во всех адресах.
:::

```exercise
id: quiz-admin
type: quiz
prompt: Кого пустят в админку Django (`/admin/`)?
options:
  - "Только пользователей с is_superuser=True"
  - "Активных пользователей с is_staff=True"
  - "Любого вошедшего пользователя"
  - "Пользователей, у которых есть право admin.view"
answer: 1
explain: |
  В админку входит активный сотрудник (`is_staff`). Что он там увидит, решают
  права: без них страница админки будет пустой. Суперпользователь видит всё.
```

```exercise
id: json-decorators
type: code
title: Декораторы доступа для API
django: true
prompt: |
  Напишите два декоратора для JSON-view:

  - `api_login_required` — аноним получает 401 и `{"detail": "Нужно войти"}`;
  - `staff_required` — аноним получает 401 (как выше), вошедший не сотрудник —
    403 и `{"detail": "Только для сотрудников"}`.

  Используйте `@wraps`, чтобы у view сохранилось имя. View и адреса уже есть.
starter: |
  from functools import wraps
  from django.http import JsonResponse
  from django.urls import path

  def api_login_required(view):
      return view

  def staff_required(view):
      return view

  @api_login_required
  def profile(request):
      return JsonResponse({"username": request.user.username})

  @staff_required
  def stats(request):
      return JsonResponse({"books": 42})

  urlpatterns = [path("profile/", profile), path("stats/", stats)]
solution: |
  from functools import wraps
  from django.http import JsonResponse
  from django.urls import path

  def api_login_required(view):
      @wraps(view)
      def wrapper(request, *args, **kwargs):
          if not request.user.is_authenticated:
              return JsonResponse({"detail": "Нужно войти"}, status=401)
          return view(request, *args, **kwargs)
      return wrapper

  def staff_required(view):
      @wraps(view)
      def wrapper(request, *args, **kwargs):
          if not request.user.is_authenticated:
              return JsonResponse({"detail": "Нужно войти"}, status=401)
          if not request.user.is_staff:
              return JsonResponse({"detail": "Только для сотрудников"}, status=403)
          return view(request, *args, **kwargs)
      return wrapper

  @api_login_required
  def profile(request):
      return JsonResponse({"username": request.user.username})

  @staff_required
  def stats(request):
      return JsonResponse({"books": 42})

  urlpatterns = [path("profile/", profile), path("stats/", stats)]
check: |
  from django.contrib.auth.models import User
  from django_lab import client

  User.objects.all().delete()
  anna = User.objects.create_user("anna")
  olga = User.objects.create_user("olga", is_staff=True)

  guest = client(urlpatterns)
  r = guest.get("/profile/")
  assert r.status_code == 401 and r.json() == {"detail": "Нужно войти"}, f"Аноним на /profile/: ожидали 401, получили {r.status_code}"
  r = guest.get("/stats/")
  assert r.status_code == 401, f"Аноним на /stats/: ожидали 401, получили {r.status_code}"

  reader = client(urlpatterns)
  reader.force_login(anna)
  r = reader.get("/profile/")
  assert r.status_code == 200 and r.json() == {"username": "anna"}, f"Читательница на /profile/: получили {r.status_code}"
  r = reader.get("/stats/")
  assert r.status_code == 403 and r.json() == {"detail": "Только для сотрудников"}, f"Читательница на /stats/: ожидали 403, получили {r.status_code}"

  staff = client(urlpatterns)
  staff.force_login(olga)
  r = staff.get("/stats/")
  assert r.status_code == 200 and r.json() == {"books": 42}, f"Сотрудница на /stats/: ожидали 200, получили {r.status_code}"
  assert profile.__name__ == "profile" and stats.__name__ == "stats", "Используйте @wraps(view), чтобы сохранить имена функций"
hints:
  - "Декоратор возвращает новую функцию `wrapper(request, *args, **kwargs)`, которая либо отвечает ошибкой, либо вызывает `view`."
  - "Внутри: `if not request.user.is_authenticated: return JsonResponse({...}, status=401)`; для сотрудников ещё `if not request.user.is_staff: ... status=403`."
  - "Над `def wrapper` поставьте `@wraps(view)`, в конце декоратора — `return wrapper`, в конце wrapper — `return view(request, *args, **kwargs)`."
explain: |
  Декоратор — то же middleware, только для одной view. Порядок проверок важен:
  сначала «кто вы» (401), потом «можно ли вам» (403), иначе аноним получит
  403 и фронтенд не поймёт, что нужно показать форму входа.
```

```exercise
id: quiz-idor
type: quiz
prompt: |
  Анна вошла и запрашивает `GET /api/loans/2`, а выдача № 2 принадлежит
  Борису. Какой ответ правильный?
options:
  - "200 и данные выдачи: Анна ведь вошла"
  - "401: попросить Анну войти"
  - "404, как будто такой выдачи нет"
  - "500: ошибка сервера"
answer: 2
explain: |
  Анна вошла, поэтому 401 неверен, а данные Бориса ей видеть нельзя. 404
  лучше, чем 403: он не подтверждает, что выдача № 2 существует. Такой ответ
  получается сам, если искать выдачу с условием `user=request.user`.
```

## Итог
- `is_active`, `is_staff`, `is_superuser` и права `app.action_model` через `has_perm`.
- Суперпользователю `has_perm` отвечает `True` на всё: права проверяйте под обычным пользователем.
- `@login_required` — для HTML-страниц: перенаправляет на вход с `?next=`.
- В API: 401 — не вошёл, 403 — нельзя; в Ninja — `auth=` и `HttpError(403)`.
- Чужие объекты: условие `user=request.user` в самом запросе, ответ 404.
- Блокировка (`is_active = False`) действует со следующего запроса.
- Проверяет сервер, а не скрытая кнопка.

# Босс главы: выдача книг {#boss}

Модель `Loan` — выдача книги читателю. Соберите API выдачи на Ninja: вход по сессии, CSRF, ограничения и проверка «чья это выдача». Изменение книги и выдачи завёрнуто в `transaction.atomic()` — блок, который сохраняется в базу целиком или не сохраняется вовсе.

В этой задаче сходится вся глава. Вход по сессии и `django_auth` — из урока про сессии. Адрес `/csrf` и проверка токена на каждом POST — из урока про CSRF: проверка задачи включит её по-настоящему. Условие «выдачу закрывает её читатель или сотрудник» и ответ 404 на чужую выдачу — из урока про права. Начните с `GET /csrf` и `POST /books/{book_id}/take`, проверяя ответы по одному, потом добавьте список и возврат. Порядок проверок при выдаче важен: сначала «есть ли книга», потом «свободна ли», потом «не много ли у читателя книг».

```exercise
id: boss-loans
type: code
boss: true
title: API выдачи книг
django: true
prompt: |
  Модели и схемы уже есть. Допишите адреса в `api` (подключать к `urls` не
  нужно — проверка сделает это сама и включит проверку CSRF):

  - `GET /csrf` — открытый, возвращает `{"csrftoken": get_token(request)}`.
  - `POST /books/{book_id}/take` — только вошедшим (`django_auth`):
    нет книги — 404 `{"detail": "Книга не найдена"}`; книга недоступна —
    409 `{"detail": "Книгу уже взяли"}`; у читателя уже 3 невозвращённые
    книги — 409 `{"detail": "Нельзя взять больше 3 книг"}`. Иначе книга
    становится недоступной, создаётся `Loan` для `request.user` со сроком
    `timezone.now() + timedelta(days=14)`; ответ — 201 и `LoanOut`.
  - `GET /me/loans` — только вошедшим: невозвращённые выдачи **текущего**
    читателя по сроку (`due_at`), список `LoanOut`.
  - `POST /loans/{loan_id}/return` — только вошедшим: выдачу может закрыть
    её читатель или сотрудник (`is_staff`). Чужая, несуществующая или уже
    закрытая выдача — 404 `{"detail": "Выдача не найдена"}`. Иначе
    `returned_at = timezone.now()`, книга снова доступна, ответ — `LoanOut`.
starter: |
  from datetime import datetime, timedelta
  from django.conf import settings
  from django.db import models, transaction
  from django.middleware.csrf import get_token
  from django.utils import timezone
  from ninja import NinjaAPI, Schema, Field
  from ninja.security import django_auth
  from django_lab import create_tables

  class Author(models.Model):
      name = models.CharField(max_length=200)

  class Book(models.Model):
      title = models.CharField(max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
      year = models.PositiveIntegerField(null=True, blank=True)
      is_available = models.BooleanField(default=True)

  class Loan(models.Model):
      user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="loans")
      book = models.ForeignKey(Book, on_delete=models.CASCADE, related_name="loans")
      taken_at = models.DateTimeField(default=timezone.now)
      due_at = models.DateTimeField()
      returned_at = models.DateTimeField(null=True, blank=True)

  create_tables(Author, Book, Loan)

  LOAN_DAYS = 14
  MAX_ACTIVE_LOANS = 3

  class LoanOut(Schema):
      id: int
      book_id: int
      book_title: str = Field(alias="book.title")
      due_at: datetime
      returned_at: datetime | None

  class ErrorOut(Schema):
      detail: str

  api = NinjaAPI()

  # Ваши адреса
solution: |
  from datetime import datetime, timedelta
  from django.conf import settings
  from django.db import models, transaction
  from django.middleware.csrf import get_token
  from django.utils import timezone
  from ninja import NinjaAPI, Schema, Field
  from ninja.security import django_auth
  from django_lab import create_tables

  class Author(models.Model):
      name = models.CharField(max_length=200)

  class Book(models.Model):
      title = models.CharField(max_length=200)
      author = models.ForeignKey(Author, on_delete=models.CASCADE, related_name="books")
      year = models.PositiveIntegerField(null=True, blank=True)
      is_available = models.BooleanField(default=True)

  class Loan(models.Model):
      user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="loans")
      book = models.ForeignKey(Book, on_delete=models.CASCADE, related_name="loans")
      taken_at = models.DateTimeField(default=timezone.now)
      due_at = models.DateTimeField()
      returned_at = models.DateTimeField(null=True, blank=True)

  create_tables(Author, Book, Loan)

  LOAN_DAYS = 14
  MAX_ACTIVE_LOANS = 3

  class LoanOut(Schema):
      id: int
      book_id: int
      book_title: str = Field(alias="book.title")
      due_at: datetime
      returned_at: datetime | None

  class ErrorOut(Schema):
      detail: str

  api = NinjaAPI()

  @api.get("/csrf")
  def csrf(request):
      return {"csrftoken": get_token(request)}

  @api.post("/books/{book_id}/take", auth=django_auth,
            response={201: LoanOut, 404: ErrorOut, 409: ErrorOut})
  def take_book(request, book_id: int):
      with transaction.atomic():
          book = Book.objects.select_for_update().filter(id=book_id).first()
          if book is None:
              return 404, {"detail": "Книга не найдена"}
          if not book.is_available:
              return 409, {"detail": "Книгу уже взяли"}
          active = request.user.loans.filter(returned_at__isnull=True).count()
          if active >= MAX_ACTIVE_LOANS:
              return 409, {"detail": "Нельзя взять больше 3 книг"}
          book.is_available = False
          book.save()
          loan = Loan.objects.create(
              user=request.user,
              book=book,
              due_at=timezone.now() + timedelta(days=LOAN_DAYS),
          )
      return 201, loan

  @api.get("/me/loans", auth=django_auth, response=list[LoanOut])
  def my_loans(request):
      return (
          request.user.loans.filter(returned_at__isnull=True)
          .select_related("book")
          .order_by("due_at")
      )

  @api.post("/loans/{loan_id}/return", auth=django_auth, response={200: LoanOut, 404: ErrorOut})
  def return_book(request, loan_id: int):
      loans = Loan.objects.select_related("book").filter(returned_at__isnull=True)
      if not request.user.is_staff:
          loans = loans.filter(user=request.user)
      loan = loans.filter(id=loan_id).first()
      if loan is None:
          return 404, {"detail": "Выдача не найдена"}
      with transaction.atomic():
          loan.returned_at = timezone.now()
          loan.save()
          loan.book.is_available = True
          loan.book.save()
      return loan
check: |
  from datetime import timedelta
  from django.contrib.auth.models import User
  from django.urls import path
  from django.utils import timezone
  from django_lab import client

  Loan.objects.all().delete()
  Book.objects.all().delete()
  Author.objects.all().delete()
  User.objects.all().delete()
  anna = User.objects.create_user("anna", password="x")
  boris = User.objects.create_user("boris", password="x")
  olga = User.objects.create_user("olga", password="x", is_staff=True)
  author = Author.objects.create(name="Михаил Булгаков")
  books = [Book.objects.create(title=t, author=author)
           for t in ["Мастер и Маргарита", "Белая гвардия", "Бег", "Морфий"]]
  urls = [path("api/", api.urls)]

  def browser(user=None):
      c = client(urls, enforce_csrf_checks=True)
      if user is not None:
          c.force_login(user)
      try:
          r = c.get("/api/csrf")
      except Exception as e:
          raise AssertionError(f"GET /api/csrf не найден: {e}")
      assert r.status_code == 200 and "csrftoken" in r.json(), f"GET /api/csrf должен вернуть {{'csrftoken': ...}}, получили {r.status_code}"
      return c, r.json()["csrftoken"]

  def post(c, token, url):
      try:
          if token is None:
              return c.post(url)
          return c.post(url, headers={"X-CSRFToken": token})
      except Exception as e:
          raise AssertionError(f"POST {url}: адрес не найден ({e})")

  def body(r):
      try:
          return r.json()
      except Exception:
          return r.content[:200]

  guest, guest_token = browser()
  r = post(guest, guest_token, f"/api/books/{books[0].id}/take")
  assert r.status_code == 401, f"Аноним берёт книгу: ожидали 401, получили {r.status_code} {body(r)!r}"

  a, a_token = browser(anna)
  r = post(a, None, f"/api/books/{books[0].id}/take")
  assert r.status_code == 403, f"POST без X-CSRFToken: ожидали 403, получили {r.status_code}. Выдача защищена django_auth?"
  assert Loan.objects.count() == 0, "Запрос без CSRF-токена не должен ничего создавать"

  before = timezone.now()
  r = post(a, a_token, f"/api/books/{books[0].id}/take")
  assert r.status_code == 201, f"anna берёт книгу: ожидали 201, получили {r.status_code} {body(r)!r}"
  loan = Loan.objects.get()
  assert loan.user == anna and loan.book == books[0], "Выдача должна быть оформлена на request.user и эту книгу"
  delta = loan.due_at - before
  assert timedelta(days=13, hours=23) < delta < timedelta(days=14, minutes=5), f"Срок возврата — через 14 дней, а получилось {delta}"
  data = r.json()
  assert data["id"] == loan.id and data["book_title"] == "Мастер и Маргарита" and data["returned_at"] is None, f"Ответ LoanOut: получили {data!r}"
  books[0].refresh_from_db()
  assert books[0].is_available is False, "Выданная книга должна стать недоступной"

  b, b_token = browser(boris)
  r = post(b, b_token, f"/api/books/{books[0].id}/take")
  assert r.status_code == 409 and r.json() == {"detail": "Книгу уже взяли"}, f"Занятая книга: получили {r.status_code} {body(r)!r}"
  r = post(a, a_token, "/api/books/999/take")
  assert r.status_code == 404 and r.json() == {"detail": "Книга не найдена"}, f"Нет книги: получили {r.status_code} {body(r)!r}"

  for book in books[1:3]:
      r = post(a, a_token, f"/api/books/{book.id}/take")
      assert r.status_code == 201, f"anna берёт «{book.title}»: ожидали 201, получили {r.status_code} {body(r)!r}"
  r = post(a, a_token, f"/api/books/{books[3].id}/take")
  assert r.status_code == 409 and r.json() == {"detail": "Нельзя взять больше 3 книг"}, f"Четвёртая книга: получили {r.status_code} {body(r)!r}"
  books[3].refresh_from_db()
  assert books[3].is_available, "Книга, которую не выдали из-за лимита, должна остаться доступной"

  r = a.get("/api/me/loans")
  assert r.status_code == 200, f"GET /api/me/loans: ожидали 200, получили {r.status_code}"
  titles = [x["book_title"] for x in r.json()]
  assert titles == ["Мастер и Маргарита", "Белая гвардия", "Бег"], f"Выдачи anna по сроку: получили {titles!r}"
  assert b.get("/api/me/loans").json() == [], "У boris выдач нет — он не должен видеть чужие"
  assert guest.get("/api/me/loans").status_code == 401, "Аноним не должен видеть выдачи: ожидали 401"

  r = post(b, b_token, f"/api/loans/{loan.id}/return")
  assert r.status_code == 404 and r.json() == {"detail": "Выдача не найдена"}, f"boris закрывает выдачу anna: ожидали 404, получили {r.status_code}"
  r = post(a, a_token, f"/api/loans/{loan.id}/return")
  assert r.status_code == 200, f"anna возвращает книгу: ожидали 200, получили {r.status_code} {body(r)!r}"
  loan.refresh_from_db()
  books[0].refresh_from_db()
  assert loan.returned_at is not None and books[0].is_available, "После возврата: returned_at заполнен, книга снова доступна"
  r = post(a, a_token, f"/api/loans/{loan.id}/return")
  assert r.status_code == 404, f"Повторный возврат: ожидали 404, получили {r.status_code}"

  o, o_token = browser(olga)
  second = Loan.objects.get(book=books[1])
  r = post(o, o_token, f"/api/loans/{second.id}/return")
  assert r.status_code == 200, f"Сотрудница закрывает выдачу anna: ожидали 200, получили {r.status_code} {body(r)!r}"
  titles = [x["book_title"] for x in a.get("/api/me/loans").json()]
  assert titles == ["Бег"], f"У anna осталась одна выдача, получили {titles!r}"
hints:
  - "Все адреса, кроме `/csrf`, — с `auth=django_auth`; несколько кодов — `response={201: LoanOut, 404: ErrorOut, 409: ErrorOut}` и `return 409, {...}`."
  - "Лимит: `request.user.loans.filter(returned_at__isnull=True).count() >= MAX_ACTIVE_LOANS`. Мои выдачи — тот же фильтр с `.order_by(\"due_at\")`. Для возврата начните с `Loan.objects.filter(returned_at__isnull=True)` и сузьте до `user=request.user`, если это не сотрудник."
  - "Выдача: `with transaction.atomic():` → найти книгу → три проверки → `book.is_available = False; book.save()` → `loan = Loan.objects.create(user=request.user, book=book, due_at=timezone.now() + timedelta(days=LOAN_DAYS))` → `return 201, loan`."
explain: |
  Пользователь берётся только из `request.user` — его нельзя подделать, в
  отличие от `user_id` в теле запроса. Чужая выдача даёт 404, а не 403: так не
  раскрывается даже факт её существования. `transaction.atomic()` вместе с
  `select_for_update()` (в PostgreSQL он блокирует строку книги) не даёт двум
  читателям одновременно взять один экземпляр, а CSRF-защиту `django_auth`
  включает сам.
```
