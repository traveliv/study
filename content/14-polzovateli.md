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

# Пользователи в Django {#auth-basics}

## Зачем это
Регистрация, вход, хранение паролей — задачи, которые есть почти в каждом
проекте. В Django для них уже есть готовое приложение `django.contrib.auth`.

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
  В мире Node вход обычно собирают из библиотек (Auth.js, Passport, Lucia) и
  своей таблицы пользователей. В Django модель, хеширование, сессии и права уже
  есть и связаны между собой: админка, ORM и API пользуются одним и тем же User.
```

:::trap Ловушка: create вместо create_user
`User.objects.create(username="anna", password="123")` сохранит пароль как
есть, строкой `"123"`. Войти с ним не получится — Django ждёт в поле хеш, — а
сам пароль окажется в базе открытым текстом. Всегда `create_user` или
`set_password`.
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

## Итог
- `django.contrib.auth` — готовые пользователи, пароли, вход и права.
- `create_user` хеширует пароль; `create` с паролем — ошибка.
- `authenticate` возвращает пользователя или `None`.
- `request.user.is_authenticated` отличает вошедшего от `AnonymousUser`.

# Вход по сессии {#sessions}

## Зачем это
HTTP не помнит прошлых запросов. Чтобы после входа сервер узнавал читателя
в каждом следующем запросе, нужна сессия.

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

## Итог
- `login(request, user)` — запись сессии на сервере и cookie `sessionid` с ключом.
- Cookie `HttpOnly`, `SameSite=Lax`, живёт две недели; JS её не видит.
- Middleware по cookie находит сессию и заполняет `request.user`.
- `logout(request)` удаляет сессию; где их хранить — решает `SESSION_ENGINE`.

# Сессия против JWT в localStorage {#session-vs-jwt}

## Зачем это
Во фронтенд-мире частый вариант входа — JWT в `localStorage`. Полезно
понимать, чем он отличается от сессии Django и почему для веб-приложения
сессия в cookie обычно надёжнее.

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

Если фронтенд на Next живёт на другом адресе, cookie тоже работают: либо
Next проксирует `/api/*` на Django (`rewrites` в `next.config`), и для
браузера всё на одном домене, либо API на соседнем поддомене
(`api.example.com`), а `fetch` идёт с `credentials: "include"` и настроенным
CORS (`django-cors-headers`, `CORS_ALLOW_CREDENTIALS = True`).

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

## Итог
- JWT хранит данные в токене; сессия — на сервере, в cookie только ключ.
- XSS забирает токен из `localStorage`, но не может прочитать `HttpOnly`-cookie.
- Сессию можно отозвать сразу — удалить запись.
- Для фронтенда на другом адресе — прокси в Next или CORS с `credentials: "include"`.

# CSRF: чужой сайт от вашего имени {#csrf}

## Зачем это
Cookie браузер прикладывает сам — даже к запросу, который запустил чужой
сайт. CSRF-защита не даёт такому запросу что-то изменить.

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

## Итог
- CSRF — чужой сайт отправляет запрос, а браузер прикладывает ваши cookie.
- Защита: cookie `csrftoken` + то же значение в заголовке `X-CSRFToken`; иначе 403.
- GET, HEAD, OPTIONS не проверяются — поэтому они не должны ничего менять.
- `enforce_csrf_checks=True` в тестовом клиенте; `CSRF_TRUSTED_ORIGINS` для фронтенда на другом домене.

# Хеширование паролей {#passwords}

## Зачем это
Базы утекают: через бэкап, ошибку в доступе, SQL-инъекцию. Пароль из базы
не должен превращаться в пароль от почты пользователя.

## Как это устроено
Пароль никогда не хранят — хранят **хеш**: результат односторонней функции.
Из хеша пароль не восстановить, но можно проверить: захешировать введённое
и сравнить.

```python
import hashlib

print(hashlib.sha256(b"library-2026").hexdigest())
print(hashlib.sha256(b"library-2026").hexdigest())
print(hashlib.sha256(b"library-2027").hexdigest())
```

Простого хеша мало, и вот почему:

- одинаковые пароли дают одинаковые хеши — видно, у кого пароль совпадает,
  а для популярных паролей есть готовые таблицы «хеш → пароль». Лечится
  **солью** — случайной строкой, которую добавляют к паролю перед хешированием
  и хранят рядом;
- SHA-256 и MD5 быстрые: видеокарта перебирает миллиарды вариантов в
  секунду. Нужны **медленные** хеши: PBKDF2 (повторяет хеширование
  1 500 000 раз в Django 6.1), bcrypt, scrypt или Argon2 (ещё и требует
  много памяти — перебор на видеокартах дорожает).

Django всё это делает сам. Формат поля `password`:
`алгоритм$итерации$соль$хеш`, например
`pbkdf2_sha256$1500000$XyZ...$AbC...=`.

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

`set_password` только меняет поле в объекте — не забывайте `save()`. Смена
пароля заодно делает недействительными остальные сессии пользователя: в
сессии хранится отпечаток хеша пароля. Чтобы не выкинуть текущую вкладку,
во view после смены вызывают `update_session_auth_hash(request, user)`.

:::note Почему в тренажёре MD5
Посмотрите на вывод: в тренажёре хеши начинаются с `md5$`. Python в браузере
медленный, и PBKDF2 с полутора миллионами повторов тормозил бы каждую задачу.
Это сделано только для учебной песочницы. В настоящем проекте оставьте
значение по умолчанию (PBKDF2) или поставьте Argon2 первым в
`PASSWORD_HASHERS` (`pip install "django[argon2]"`). Если алгоритм или число
повторов поменяются, Django перехеширует пароль при следующем входе
пользователя.
:::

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
  это `md5` ради скорости, в проекте будет `pbkdf2_sha256` или `argon2`.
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

## Итог
- Пароль не хранят — хранят медленный хеш с солью (PBKDF2, Argon2).
- Формат: `алгоритм$итерации$соль$хеш`; Django сам перехеширует при входе.
- `set_password` + `save()`, `check_password` — для проверки.
- MD5 в тренажёре — только ради скорости, в проекте так нельзя.

# Свой User {#custom-user}

## Зачем это
Часто входят по email, а не по имени, или пользователю нужны свои поля.
Решать это надо в самом начале проекта — потом очень дорого.

## Как это устроено
Свою модель пользователя наследуют от одного из двух классов:

- `AbstractUser` — всё, что есть у стандартного `User`, плюс ваши поля;
  можно и убрать лишнее (например, `username`);
- `AbstractBaseUser` — только пароль и `last_login`, остальное описываете
  сами (для прав добавляют `PermissionsMixin`).

Вход по email на основе `AbstractUser`:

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

Почему в начале: первая же миграция создаёт таблицу `auth_user`, а все
`ForeignKey` на пользователя (выдачи, комментарии, логи) ссылаются на неё.
Поменять `AUTH_USER_MODEL` потом — значит вручную переносить данные и
переписывать миграции. Поэтому документация Django советует заводить свой
`User` в каждом новом проекте, даже если пока хватает стандартного.

В тренажёре своего `User` нет, там стандартный:

```python django
from django.contrib.auth import get_user_model

User = get_user_model()
print(User, User.USERNAME_FIELD)
print(User._meta.get_field("email").unique)
```

`email` у стандартного `User` не уникален — ещё одна причина завести свой.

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

## Итог
- Свой `User` — от `AbstractUser` (всё стандартное + ваше) или `AbstractBaseUser` (всё сами).
- `AUTH_USER_MODEL = "accounts.User"`, `USERNAME_FIELD = "email"`, свой менеджер с `create_user`.
- В моделях — `settings.AUTH_USER_MODEL`, в коде — `get_user_model()`.
- Решайте до первой миграции: потом замена очень дорогая.

# Вход по коду из письма {#login-code}

## Зачем это
Многие сервисы входят без пароля: вводите email, получаете код из шести цифр,
вводите его. Паролей, которые можно украсть или забыть, нет вовсе.

## Как это устроено
Схема общая для любого фреймворка:

1. Пользователь вводит email. Сервер создаёт случайный код, **хранит его
   хеш** и время создания, а сам код отправляет письмом (письма уходят в
   фоне — глава 15).
2. Пользователь вводит код. Сервер берёт последний неиспользованный код для
   этого email и проверяет: не истёк ли, не исчерпаны ли попытки, совпадает
   ли хеш.
3. Совпал — код помечается использованным, пользователь входит
   (`login(request, user)`).

Шесть цифр — всего миллион вариантов, поэтому защита держится на
ограничениях:

- **срок жизни** — 10 минут;
- **попытки** — 5 на код, потом код сгорает: шанс угадать — 1 к 200 000;
- **частота** — новый код не чаще раза в минуту на email;
- **хеш, а не код** — утечка базы не даёт готовых кодов. Хешируем с
  `SECRET_KEY` (HMAC), иначе миллион вариантов перебирается мгновенно;
- **сравнение за постоянное время** — `hmac.compare_digest`, чтобы по времени
  ответа нельзя было угадывать код по цифре.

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

`secrets` — модуль для криптографически стойких случайных чисел. Обычный
`random` для кодов и токенов не годится: его последовательность можно
предсказать.

Модель кода:

```python static
class LoginCode(models.Model):
    email = models.EmailField()
    code_hash = models.CharField(max_length=64)
    created_at = models.DateTimeField()
    attempts = models.PositiveSmallIntegerField(default=0)
    used_at = models.DateTimeField(null=True, blank=True)
```

Время `now` в задачах передаётся параметром: так функцию легко проверить
на «прошло 11 минут», не дожидаясь их.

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
Отвечайте одинаково, есть ли email в базе или нет («Если такой адрес есть,
мы отправили код»). Иначе форма входа превращается в способ проверить, кто
зарегистрирован в вашем сервисе.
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

## Итог
- Код — `secrets`, в базе — HMAC от кода, сравнение — `hmac.compare_digest`.
- Ограничения: срок жизни, число попыток, частота выдачи, одноразовость.
- Ответ формы не должен выдавать, есть ли такой email.
- `now` параметром — функции со временем легко тестировать.

# Права и проверки доступа {#permissions}

## Зачем это
Брать книги может любой вошедший читатель, а смотреть статистику и
принимать книги назад — только библиотекари. Это нужно проверять на сервере
в каждом запросе.

## Как это устроено
Уровни доступа в Django:

- `is_authenticated` — вошёл ли вообще;
- `is_active` — не заблокирован ли (заблокированный войти не может);
- `is_staff` — сотрудник: пускают в админку;
- `is_superuser` — все права без исключений;
- **права** (permissions) — для каждой модели Django создаёт
  `add_`, `change_`, `delete_`, `view_`: `user.has_perm("library.change_book")`.
  Права раздают пользователям или группам («Библиотекари»).

```python django
from django.contrib.auth.models import User

reader = User.objects.create_user("anna")
librarian = User.objects.create_user("olga", is_staff=True)
admin = User.objects.create_superuser("admin", "admin@example.com", "x")

for user in [reader, librarian, admin]:
    print(user.username, user.is_staff, user.is_superuser, user.has_perm("library.change_book"))
```

У сотрудника `is_staff` ещё нет права менять книги: его выдают отдельно.
Суперпользователю можно всё.

Для обычных HTML-страниц есть декоратор `@login_required`: аноним
перенаправляется на страницу входа.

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

Для JSON API перенаправление не подходит — фронтенду нужен код: 401
(«войдите»), 403 («нельзя»). В Ninja это `auth=django_auth` и проверка
внутри: `if not request.user.is_staff: raise HttpError(403, "...")`. Для
обычных view — свой декоратор.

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

:::trap Ловушка: спрятать кнопку — не защита
Если кнопка «Статистика» скрыта на фронтенде, адрес `/api/stats` всё равно
доступен любому, кто знает его или посмотрит в DevTools. Права проверяет
только сервер — в каждом запросе.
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

## Итог
- `is_active`, `is_staff`, `is_superuser` и права `app.action_model` через `has_perm`.
- `@login_required` — для HTML-страниц: перенаправляет на вход.
- В API: 401 — не вошёл, 403 — нельзя; в Ninja — `auth=` и `HttpError(403)`.
- Проверяет сервер, а не скрытая кнопка.

# Босс главы: выдача книг {#boss}

Модель `Loan` — выдача книги читателю. Соберите API выдачи на Ninja: вход по
сессии, CSRF, ограничения и проверка «чья это выдача». Изменение книги и
выдачи завёрнуто в `transaction.atomic()` — блок, который сохраняется в базу
целиком или не сохраняется вовсе.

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
