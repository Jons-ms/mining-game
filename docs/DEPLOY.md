# Розгортання серверної версії CRYP Mining (без терміналу і без ключів)

Усе виконує GitHub Actions. Вам потрібні лише кліки в браузері. **JSON-ключів немає**: Google пускає workflow через GitHub OIDC (Workload Identity Federation), і лише якщо в токені одночасно збігаються репозиторій, файл workflow у `main`, гілка запуску, тип події та середовище `production`.

## Стан: міграцію завершено (5.12.2026)

Усі кроки розділу 4 виконані й завершилися успішно (дані з журналів **Deploy Firebase** на вкладці Actions):

| Крок | Коміт | Результат |
|---|---|---|
| `backup` | `69a4ff9` | повний експорт Firestore у `cryp-togame-firestore-backups` |
| `deploy-functions` | `69a4ff9` | п'ять функцій розгорнуті |
| `migrate-dry-run` | `69a4ff9` | 13 гравців, проблем немає |
| `deploy-rules` | `69a4ff9` | нові правила опубліковані (з того часу `firestore.rules` не змінювався) |
| `migrate-apply` | `69a4ff9` | мігровано 13 з 13, `problems: []`, перший знімок Подіуму створено |
| злиття `server-migration` у `main` (PR #12) | `0160ae0` | новий сайт опубліковано |
| `migrate-apply` повторно | `69a4ff9` | 13 уже мігровані, нових записів немає |
| `deploy-functions` | `3052cdc` | функції оновлені після виправлень входу (PR #19, #20) |

Перевірено після завершення: файли сайту на GitHub Pages збігаються з `main` байт у байт; функції відповідають і відхиляють виклики без входу (`UNAUTHENTICATED`); читання `podium/current` без входу відхиляють правила; усі тести проходять (клієнт 74, сервер 78).

Гілка `server-migration` повністю злита в `main` і більше не потрібна для розгортань: **для всіх подальших кроків беріть SHA з `main`**. Розділи 1–3 описують одноразове налаштування, яке вже виконане; розділ 4 лишається довідкою про те, як ішла міграція.

### Подальші оновлення

| Що змінилося в коміті, злитому в `main` | Що запустити |
|---|---|
| лише файли сайту (`index.html`, `*.js`, `style.css`) | нічого: GitHub Pages публікує сайт сам після злиття |
| `functions/` | `deploy-functions` з SHA цього коміту з `main`, **одразу після злиття**: сайт і функції мають бути з одного коміту. Якщо зміна сайту залежить від нової функції, спершу злийте й розгорніть функції, а вже потім сайт |
| `firestore.rules` або `firestore.indexes.json` | `deploy-rules` з SHA цього коміту з `main` (публікує правила й складені індекси) |
| перед ризикованою зміною даних | `backup` |

Після зміни файлу сайту збільшіть його `?v=` в `index.html` (для файлів лабораторії — `LAB_VERSION` у `game.js` і `?v=` самого `game.js`). За цими номерами відкрита гра помічає нову версію: коли гравець повертається після перерви від 5 хвилин, сторінка перезавантажується сама. Без цього програма на домашньому екрані телефону днями працює зі старими файлами.

### Етап «серверні курси»

Курси CRYP і Blue та історію графіка тепер пише лише нова функція `marketTick`; правила закривають браузеру запис у `market/*` і `marketHistory`. Зміна торкається і сайту, і `functions/`, і `firestore.rules`, тому після злиття в `main` — у такому порядку, з SHA злиття:

1. `deploy-functions` — **одразу** після злиття. Новий сайт публікується сам і кличе `marketTick`; поки функцію не розгорнуто, курс для нового сайту стоїть (виклик повторюється раз на 15 с, а після трьох невдач гравець бачить «Курс не оновлюється: немає зв'язку із сервером»). Старі вкладки ще рухають курс самі, тож гра не ламається.
2. `deploy-rules` — після того, як функцію розгорнуто. З цієї миті браузер не може записати курс чи точку історії; старі незакриті вкладки отримають відмову на запис курсу (продаж і решта гри в них працюють, курс оновиться після перезавантаження).

Наявні документи курсів і історії не змінюються й не мігруються: сервер продовжує з поточного курсу й тренду. Резервна копія не обов'язкова (дані гравців не змінюються).

`migrate-dry-run` і `migrate-apply` більше не потрібні: усі гравці мігровані, а повторний запуск нічого не змінить (скрипт ідемпотентний). Нові гравці створюються функцією `initPlayer` уже в новому форматі.

> **Ручного схвалення немає, і це свідоме рішення власника.** У середовищі `production` поле **Required reviewers** навмисно порожнє, щоб деплой міг виконуватися автономно. Завдання з доступом до Google стартує одразу після перевірок `guard` (гілка `main`, акаунт власника, поле confirm, повний SHA і мінімальний коміт). Тому звіряйте крок і SHA **до** натискання **Run workflow**. Не вмикайте Required reviewers без окремого рішення власника.

> Ролі нижче звірені з документацією Google (посилання в кінці), а для розкладу ще й з кодом Firebase CLI 15.37.0. Якщо запуск покаже `permission denied`, надішліть мені текст помилки: я назву одну конкретну роль, яку додати (не Editor і не Firebase Admin).

## 1. Налаштування Google Cloud (одноразово, ≈ 25 хвилин)

Усюди вгорі має бути проєкт **cryp-togame**. Номер проєкту (`PROJECT_NUMBER`) видно на головній сторінці консолі: [Dashboard](https://console.cloud.google.com/home/dashboard?project=cryp-togame).

### 1.1 Увімкніть API
Відкрийте [це посилання](https://console.cloud.google.com/flows/enableapi?apiid=iam.googleapis.com,iamcredentials.googleapis.com,sts.googleapis.com,serviceusage.googleapis.com,cloudresourcemanager.googleapis.com,firebase.googleapis.com,firebaserules.googleapis.com,firestore.googleapis.com,cloudfunctions.googleapis.com,cloudbuild.googleapis.com,artifactregistry.googleapis.com,run.googleapis.com,eventarc.googleapis.com,pubsub.googleapis.com,cloudscheduler.googleapis.com,runtimeconfig.googleapis.com,compute.googleapis.com,cloudbilling.googleapis.com,firebaseextensions.googleapis.com&project=cryp-togame) → **Next → Enable**. Розгортальник не має права вмикати API сам, тому їх вмикаємо наперед. `compute.googleapis.com` потрібен, щоб існував стандартний акаунт `PROJECT_NUMBER-compute@developer.gserviceaccount.com`: від його імені працює розклад `hourlyPodium` (див. 1.5). `cloudbilling.googleapis.com` розгортання перевіряє саме по собі: без нього запуск `deploy-functions` 27.11 зупинився з помилкою `Permissions denied enabling cloudbilling.googleapis.com`. `firebaseextensions.googleapis.com` розгортання теж намагається ввімкнути (і не може); без нього воно лише пише безпечне попередження про розширення.

### 1.2 Два сервісні акаунти
Відкрийте [Service accounts](https://console.cloud.google.com/iam-admin/serviceaccounts?project=cryp-togame) → **Create service account**. Ролі додавайте на сторінці [IAM](https://console.cloud.google.com/iam-admin/iam?project=cryp-togame) → **Grant access**.

**`firebase-migrator`**: лише дані Firestore (не може розгортати, змінювати правила чи IAM).

| Роль | Що дозволяє (за документацією) |
|---|---|
| Cloud Datastore User (`roles/datastore.user`) | читання й запис документів, транзакції |

**`firebase-deployer`**: розгортання й бекап.

| Роль | Навіщо | Статус |
|---|---|---|
| Cloud Functions Developer (`roles/cloudfunctions.developer`) | створення, оновлення й видалення функцій, завантаження коду. Admin не потрібен: його єдина відмінність, `setIamPolicy`, для функцій 2-го покоління не використовується | підтверджено |
| Cloud Run Admin (`roles/run.admin`) | функції 2-го покоління працюють у Cloud Run. Дозвіл `run.services.setIamPolicy` (відкрити виклик гравцям) є лише в Admin, у Developer його немає | підтверджено |
| Cloud Scheduler Admin (`roles/cloudscheduler.admin`) | під час кожного `deploy-functions` Firebase CLI читає завдання розкладу `hourlyPodium` і створює або оновлює його (1.5). Для щоденної роботи самого розкладу ця роль не потрібна | обов'язкова (за кодом CLI) |
| Firebase Rules Admin (`roles/firebaserules.admin`) | `firebaserules.rulesets.create/get/list/delete`, `releases.create/get/list/update` | підтверджено |
| Firebase Viewer (`roles/firebase.viewer`) | читання конфігурації проєкту | з практики |
| Service Usage Consumer (`roles/serviceusage.serviceUsageConsumer`) | користування увімкненими API | підтверджено |
| Cloud Datastore Import Export Admin (`roles/datastore.importExportAdmin`) | `datastore.databases.export/import`, операції. Права на документи не дає | підтверджено |
| Cloud Datastore Index Admin (`roles/datastore.indexAdmin`) | `datastore.indexes.*`: `deploy-rules` створює складені індекси з `firestore.indexes.json`. Права на документи не дає | за документацією, у проді ще не перевірено |

**Pub/Sub Editor (`roles/pubsub.editor`) не потрібна.** `hourlyPodium` є функцією 2-го покоління: її завдання розкладу викликає сервіс напряму по HTTP, і CLI 15.37.0 не створює для нього тему Pub/Sub. Не видавайте цю роль; якщо вже видали, її можна прибрати (без неї розгортання я не запускав: висновок зроблено з коду CLI). API `pubsub.googleapis.com` з 1.1 усе одно має бути увімкнений: CLI перевіряє його під час розгортання.

Додатково для `firebase-deployer`, лише на конкретні ресурси:
- **Service Account User** (`roles/iam.serviceAccountUser`) **на двох стандартних акаунтах проєкту**, кожен окремо:
  - `cryp-togame@appspot.gserviceaccount.com` (стандартний акаунт App Engine). Без цього першого ж запуску `deploy-functions` 27.11 зупинився: `Missing permissions required for functions deploy. You must have permission iam.serviceAccounts.ActAs on service account cryp-togame@appspot.gserviceaccount.com`;
  - `PROJECT_NUMBER-compute@developer.gserviceaccount.com` (стандартний акаунт Compute Engine; на ньому працює розклад `hourlyPodium` і за документацією цього потребують нові проєкти).

  Для кожного: [Service accounts](https://console.cloud.google.com/iam-admin/serviceaccounts?project=cryp-togame) → відкрийте акаунт → вкладка **Principals with access → Grant access** → `firebase-deployer@cryp-togame.iam.gserviceaccount.com` → роль **Service Account User**. Це право `actAs`, яке потрібне тому, хто розгортає. Роль видається на конкретний акаунт, а не на весь проєкт: не використовуйте посилання на сторінку IAM проєкту з тексту помилки, воно веде до видачі ролі на весь проєкт.
  Якщо наступний запуск назве ще якийсь акаунт у такій самій помилці `ActAs`, додайте роль на ньому тим самим способом, а не на весь проєкт.
- **Storage Admin** (`roles/storage.admin`) **лише на окремому backup-бакеті** `cryp-togame-firestore-backups` ([Buckets](https://console.cloud.google.com/storage/browser?project=cryp-togame) → бакет → **Permissions → Grant access**). Бакет створений у Multi-region `eu`, сумісному з розташуванням Firestore. Не використовуйте `cryp-togame.firebasestorage.app` для експорту: він розташований у `us-east1` і несумісний із цією Firestore-базою.

Чи потрібен Service Account User ще й на акаунті Cloud Build? Залежить від віку проєкту:
- Проєкти, створені **після липня 2024**, збирають код від імені того ж `PROJECT_NUMBER-compute@developer.gserviceaccount.com`, тож окремий дозвіл для збирання не потрібен: достатньо пункту вище.
- Проєкти, створені **до липня 2024**, використовують старий акаунт `PROJECT_NUMBER@cloudbuild.gserviceaccount.com`. Перевірте: [IAM](https://console.cloud.google.com/iam-admin/iam?project=cryp-togame) → увімкніть **Include Google-provided role grants**. Якщо такий акаунт є серед учасників, дайте `firebase-deployer` **Service Account User** і на ньому (тим самим способом).

Ролі для самого акаунта `PROJECT_NUMBER-compute@developer.gserviceaccount.com` (на сторінці IAM → **Grant access**, учасник = цей акаунт):

| Роль | Навіщо | Статус |
|---|---|---|
| Cloud Build Service Account (`roles/cloudbuild.builds.builder`) | у нових проєктах цей акаунт збирає код; документація радить саме цю роль (логи, читання коду, запис образу в Artifact Registry) | підтверджено |
| Cloud Datastore User (`roles/datastore.user`) | функції читають і пишуть Firestore. Може вже бути в складі Editor, але не завжди | з практики |
| Eventarc Event Receiver (`roles/eventarc.eventReceiver`) | потрібна лише якщо розклад доставляє подію через Eventarc. У цьому проєкті розклад `hourlyPodium` викликає сервіс напряму (HTTP + OIDC, див. 1.5) і працює, тож видавайте її, лише якщо з'явиться помилка з `eventarc` | не потрібна, поки не буде помилки |

Необов'язковий крок `set-image-cleanup`: після кожного розгортання функцій у Artifact Registry лишаються старі образи збирання. Firebase CLI хоче налаштувати їх автоматичне видалення, а без `--force` у неінтерактивному режимі зупиняється з повідомленням про `cleanup policy`. Це лише про образи збирання, а не про функції чи дані. Щоб налаштувати політику один раз:
1. Спершу виконайте `deploy-functions`: репозиторій `gcf-artifacts` з'являється після першого розгортання.
2. [Artifact Registry](https://console.cloud.google.com/artifacts?project=cryp-togame) → відкрийте репозиторій `gcf-artifacts` (регіон `europe-west1`) → вкладка **Permissions** → **Grant access**: `firebase-deployer`, роль **Artifact Registry Repository Administrator**. Це право лише на цей репозиторій (CLI потребує `artifactregistry.repositories.update` і `artifactregistry.versions.delete`).
3. Запустіть крок `set-image-cleanup`. Образи старші за 7 днів видалятимуться автоматично, і наступні розгортання завершуватимуться без попередження.

Eventarc для `firebase-deployer`: документація описує керування тригерами як роботу службового акаунта Cloud Functions, окремої ролі для розгортальника не вимагає, тому я її не видаю. Якщо розгортання покаже помилку з `eventarc`, додамо **Eventarc Developer** (`roles/eventarc.developer`).

Не видавайте жодному акаунту Editor, Owner чи Firebase Admin.

### 1.3 Workload Identity Federation (замість ключа)
1. [Workload Identity Federation](https://console.cloud.google.com/iam-admin/workload-identity-pools?project=cryp-togame) → **Create pool**. Name: `github` → Continue.
2. Provider: **OpenID Connect (OIDC)**. Provider name: `github-actions`. Issuer (URL): `https://token.actions.githubusercontent.com`. Audiences: «Default audience».
3. Attribute mapping (рядки додаються кнопкою **Add mapping**):
   - `google.subject` = `assertion.sub`
   - `attribute.repository` = `assertion.repository`
   - `attribute.environment` = `assertion.environment`
   - `attribute.workflow_ref` = `assertion.workflow_ref`

   (Для звичайного, не reusable workflow правильний claim це `workflow_ref`; `job_workflow_ref` призначений для reusable workflow.)
4. **Attribute Conditions** → **Add condition**, вставте одним рядком:

   `assertion.repository == 'Jons-ms/mining-game' && assertion.workflow_ref == 'Jons-ms/mining-game/.github/workflows/deploy-firebase.yml@refs/heads/main' && assertion.ref == 'refs/heads/main' && assertion.event_name == 'workflow_dispatch' && assertion.environment == 'production'`

   Тобто токен видається лише цьому репозиторію, цьому файлу workflow з `main`, лише для запуску з `main`, лише для ручного запуску (`workflow_dispatch`) і лише для завдання в середовищі `production` (воно чекає на схвалення лише тоді, коли в середовищі задано Required reviewers, розділ 2). Умова Google перевіряє тільки назву середовища, а не те, чи хтось схвалив запуск.
5. **Save**.

### 1.4 Дозвіл workflow діяти від імені акаунтів
Для **кожного** з двох акаунтів: відкрийте його → вкладка **Principals with access** → **Grant access** → New principals:
`principalSet://iam.googleapis.com/projects/PROJECT_NUMBER/locations/global/workloadIdentityPools/github/attribute.environment/production`
(підставте номер проєкту) → роль **Workload Identity User** (`roles/iam.workloadIdentityUser`) → Save.

### 1.5 Розклад `hourlyPodium` у Cloud Scheduler
Функція `hourlyPodium` раз на годину (крім 01:00–06:00 за Києвом) перебудовує Подіум (документ `podium/current`). Вона не викликається грою: її запускає завдання Cloud Scheduler `firebase-schedule-hourlyPodium-europe-west1`, яке надсилає HTTP-запит на сервіс Cloud Run `hourlypodium` з підписаним токеном (OIDC). У цьому проєкті завдання налаштоване вручну, має статус **Enabled**, і перший запуск пройшов успішно.

**Розклад задається в коді.** Кожен `deploy-functions` оновлює це саме завдання значеннями з `functions/index.js` того коміту, який ви розгортаєте. Правки розкладу в консолі після розгортання не зберігаються. Firebase CLI 15.37.0 шукає завдання за повним іменем `projects/cryp-togame/locations/europe-west1/jobs/firebase-schedule-hourlyPodium-europe-west1`, тому друге не створює.

Потрібні значення (щогодини рівно о `:00`, крім тихих годин 01:00–06:00 за Києвом, без повторів): `schedule: "0 0,7-23 * * *"` (до грудня 2026 було `0 * * * *`, [PR #15](https://github.com/Jons-ms/mining-game/pull/15)), `timeZone: "Europe/Kyiv"`, `retryCount: 0`. **Перед розгортанням переконайтеся, що `commit_sha` це `69a4ff98e4418ed4947538d44573c119bda3965f` (злиття PR #15) або новіший коміт `server-migration`.** Старіший коміт виставить `every 60 minutes` і `1` повтор.

| Параметр | Після розгортання коміту зі зміною з PR #15 |
|---|---|
| Назва і регіон | `firebase-schedule-hourlyPodium-europe-west1`, `europe-west1` |
| Розклад | `0 0,7-23 * * *` (знімок о 00:00 тримається до 07:00) |
| Часовий пояс | `Europe/Kyiv` |
| Повтори після збою (`retryCount`) | `0`: якщо запуск не вдався, Подіум оновиться наступної години. `0` має бути заданий у коді явно, інакше CLI лишає попереднє значення |
| Ціль | HTTP `POST` на URL, який повертає Cloud Functions для цієї функції |
| Токен OIDC | акаунт `PROJECT_NUMBER-compute@developer.gserviceaccount.com`; audience CLI не задає, тож Cloud Scheduler бере URL цілі |

Стан завдання (Enabled / Paused) CLI не змінює. Друге завдання з'явиться лише тоді, коли наявне має **іншу** назву чи регіон: CLI його не знайде і створить своє.

> Як перевірено: за кодом Firebase CLI `v15.37.0` (`gcp/cloudscheduler.ts`: `jobFromEndpoint`, `createOrReplaceJob`; `fabricator.ts`: `upsertScheduleV2`) і виконанням `jobFromEndpoint` та `createOrReplaceJob` проти імітації Cloud Scheduler; поведінку `retryCount` у SDK з'ясовано з коду `firebase-functions` `v6.6.0`. На справжньому проєкті ці значення ще не перевірялися.

**Дозвіл на виклик** (потрібен, інакше завдання отримає `403`): сервісний акаунт завдання має мати роль **Cloud Run Invoker** (`roles/run.invoker`) **лише на сервісі `hourlypodium`**, а не на всьому проєкті і без «Allow unauthenticated». У консолі: [Cloud Run](https://console.cloud.google.com/run?project=cryp-togame) → `hourlypodium` → вкладка **Security** (у новому інтерфейсі **Permissions**) → **Grant access** → акаунт завдання, роль **Cloud Run Invoker**. Під час розгортання CLI і сам виставляє цю роль: на сервісі `hourlypodium` список учасників `roles/run.invoker` замінюється на стандартний compute-акаунт (інші учасники саме цієї ролі на цьому сервісі будуть прибрані). Видати роль вручну командою (Cloud Shell під вашим акаунтом власника):

```
gcloud run services add-iam-policy-binding hourlypodium \
  --project=cryp-togame --region=europe-west1 \
  --member="serviceAccount:PROJECT_NUMBER-compute@developer.gserviceaccount.com" \
  --role="roles/run.invoker"
```

**Як перевірити** (кожна команда лише читає, крім останньої, яка один раз запускає функцію):
```
gcloud run services describe hourlypodium --project=cryp-togame --region=europe-west1 --format="value(status.url)"
gcloud run services get-iam-policy hourlypodium --project=cryp-togame --region=europe-west1
gcloud scheduler jobs list --project=cryp-togame --location=europe-west1
gcloud scheduler jobs describe firebase-schedule-hourlyPodium-europe-west1 --project=cryp-togame --location=europe-west1
gcloud scheduler jobs run firebase-schedule-hourlyPodium-europe-west1 --project=cryp-togame --location=europe-west1
```
Очікувано: у політиці сервісу є ваш акаунт завдання з роллю `roles/run.invoker`; у `describe` стан `ENABLED`, метод `POST`, URL сервісу, `oidcToken` з compute-акаунтом, розклад `0 0,7-23 * * *` і часовий пояс `Europe/Kyiv`; після запуску в [Firestore](https://console.firebase.google.com/project/cryp-togame/firestore) оновлюється поле `updatedAt` у `podium/current`, а в журналі сервісу немає відповіді `403`.

> **Увага: до `migrate-apply` Подіум може бути неповним.** Force run (як і звичайний щогодинний запуск) враховує лише гравців, чиї документи вже ведуть функції (`serverManaged`). До кроку `migrate-apply` (розділ 4) він може записати в `podium/current` неповний або порожній список. Поле `updatedAt` при цьому оновиться: це перевіряє роботу розкладу, а не повноту рейтингу. Повний знімок робить `migrate-apply`.

Якщо не хочете користуватися Cloud Shell, те саме видно в консолі: [Cloud Scheduler](https://console.cloud.google.com/cloudscheduler?project=cryp-togame) (завдання, його стан і кнопка **Force run**) та Cloud Run → `hourlypodium` → **Security**.

**Перед наступним `deploy-functions`** виконайте `scheduler jobs list` і переконайтеся, що завдання одне і називається саме `firebase-schedule-hourlyPodium-europe-west1`. **Після розгортання** повторіть: завдання має лишитися одне, увімкнене, з параметрами з таблиці вище. Натисніть **Force run** і перевірте, що `podium/current` оновився. Якщо бачите два, залиште `firebase-schedule-hourlyPodium-europe-west1` (ним керує CLI), а інше видаліть.

## 2. Налаштування GitHub (одноразово, ≈ 5 хвилин)

1. [Settings → Environments](https://github.com/Jons-ms/mining-game/settings/environments) → `production` (якщо середовища ще немає: **New environment** → `production` → **Configure environment**):
   - **Required reviewers**: увімкніть, додайте `Jons-ms`. **Prevent self-review не вмикайте**, інакше ви не зможете схвалити власний запуск.
   - **Allow administrators to bypass configured protection rules**: зніміть позначку, щоб схвалення не можна було обійти.
   - **Deployment branches and tags** → *Selected branches and tags* → має бути `main`.
   - **Save protection rules**.

   **Поточний стан:** Required reviewers порожнє **свідомо** (рішення власника: автономний деплій), тож **ручного схвалення немає**. Пункт про Required reviewers вище виконуйте лише тоді, коли власник вирішить увімкнути схвалення. Це видно і в журналах 27.11: у перевірених запусках (№3, 4, 7, 8, 9) немає жодного запису про схвалення, а завдання `run` стартувало за кілька секунд після `guard`. Саме по собі `environment: production` у workflow нічого не зупиняє. Напис `Waiting for your approval…` у Summary завдання `guard` друкується завжди і не означає, що запуск чекає. Поки reviewer не доданий, запуск захищають лише перевірки: гілка `main`, ваш акаунт, поле confirm і SHA коміту.

   **Як переконатися, що схвалення працює:** після наступного запуску вручну `run` має стати в стан **Waiting**, а вгорі з'явитися кнопка **Review deployments**. Якщо `run` почав виконуватися одразу, захист не налаштований. Перевіряйте на кроці, який нічого не змінює (`migrate-dry-run`).
2. [Settings → Secrets and variables → Actions → вкладка Variables](https://github.com/Jons-ms/mining-game/settings/variables/actions) → **New repository variable** (це не секрети, лише адреси). Додайте три:
   - `GCP_WIF_PROVIDER` = `projects/PROJECT_NUMBER/locations/global/workloadIdentityPools/github/providers/github-actions`
   - `GCP_DEPLOYER_SA` = `firebase-deployer@cryp-togame.iam.gserviceaccount.com`
   - `GCP_MIGRATOR_SA` = `firebase-migrator@cryp-togame.iam.gserviceaccount.com`
3. [Settings → Actions → General](https://github.com/Jons-ms/mining-game/settings/actions): *Workflow permissions* → **Read repository contents and packages permissions**; *Fork pull request workflows from outside collaborators* → **Require approval for all outside collaborators**. Save.

## 3. Які права потрібні кожному кроку

| Крок | Акаунт | Потрібні права |
|---|---|---|
| `backup` | `firebase-deployer` | Cloud Datastore Import Export Admin; Storage Admin на бакеті |
| `migrate-dry-run` | `firebase-migrator` | Cloud Datastore User (лише читає) |
| `deploy-functions` | `firebase-deployer` | Cloud Functions Developer (у т.ч. `functions.list` для перегляду наявних функцій); Cloud Run Admin; Cloud Scheduler Admin; Firebase Viewer; Service Usage Consumer; Service Account User на двох акаунтах (appspot і compute, див. 1.2); увімкнені наперед API з 1.1 (зокрема `cloudbilling`) |
| `set-image-cleanup` (необов'язковий) | `firebase-deployer` | Artifact Registry Repository Administrator лише на репозиторії функцій (див. нижче) |
| `grant-token-signer` (разовий) | `firebase-deployer` | право змінювати IAM-політику service account функцій (`iam.serviceAccounts.setIamPolicy`) |
| `deploy-rules` | `firebase-deployer` | Firebase Rules Admin; Firebase Viewer; Cloud Datastore Index Admin (для `firestore.indexes.json`) |
| `migrate-apply` | `firebase-migrator` | Cloud Datastore User |
| `admin-dry-run` | `firebase-migrator` | Cloud Datastore User (лише читає) |
| `admin-apply` | `firebase-migrator` | Cloud Datastore User |
| `admin-grant` | `firebase-migrator` | Cloud Datastore User |
| `admin-revoke` | `firebase-migrator` | Cloud Datastore User |
| `admin-list` | `firebase-migrator` | Cloud Datastore User (лише читає) |
| `lab-open` | `firebase-migrator` | Cloud Datastore User |
| `lab-close` | `firebase-migrator` | Cloud Datastore User |

## 4. Як запускати кожен крок

1. [Actions](https://github.com/Jons-ms/mining-game/actions) → **Deploy Firebase** → **Run workflow** (гілка запуску має бути `main`).
2. Поля: **Step to run** — крок; **confirm** — впишіть ту саму назву кроку (захист від випадкового запуску); **commit_sha** — повні 40 символів SHA коміту, який ви перевірили; **rules_rollback** — лишайте порожнім (потрібне лише для відкату правил, розділ 5); **nickname** — лишайте порожнім (потрібне лише для адмін-акаунта, нижче). Назва гілки не приймається: код фіксується на одному коміті, тож між вашою перевіркою і запуском він змінитися не може. SHA я називаю в кожній відповіді; звірте його на вкладці **Commits** відповідного Pull Request. Беріть SHA лише з `main`: коміт поза історією `main` (чи вже злитої в неї `server-migration`) зупинить запуск ще до завдання з доступом до Google.

   **Який SHA брати.** Workflow виконує файли саме з `commit_sha`, а `guard` перевіряє, що коміт є в історії `main` (або `server-migration`, яка вже повністю злита в `main`) і що він не застарий для вибраного кроку. Для будь-якого кроку беріть останній коміт `main`: він новіший за мінімальний `69a4ff98e4418ed4947538d44573c119bda3965f`. Коміти `main`, старші за злиття міграції, містять старі правила й функції; єдиний виняток для них це свідомий відкат правил (розділ 5).

   **Цей мінімум перевіряє `guard`.** Для `deploy-functions`, `deploy-rules`, `migrate-dry-run`, `migrate-apply`, `admin-dry-run`, `admin-apply`, `admin-grant`, `admin-revoke`, `admin-list`, `lab-open` і `lab-close` він зупиняє запуск, якщо коміт не є `69a4ff9` або зробленим поверх нього. Для `backup` і `set-image-cleanup` мінімуму немає. Мінімум не гарантує, що це саме перевірений вами коміт, тому SHA все одно звіряйте **до** натискання **Run workflow**. Не користуйтеся кнопкою **Re-run** на запусках, зроблених до появи цієї перевірки: вони виконуються зі старою версією workflow.

3. Відкрийте запуск. Завдання `guard` показує SHA, тему коміту і посилання на нього (також у **Summary** запуску). **Якщо Required reviewers налаштовано** (розділ 2), з'явиться жовте повідомлення **Review deployments** → поставте галочку `production` → **Approve and deploy**, лише якщо SHA збігається з перевіреним вами; до схвалення жодних доступів до Google немає. **Якщо не налаштовано**, крок виконається одразу після **Run workflow**, тому звіряйте крок і SHA **до** натискання.
4. Дочекайтеся зеленої позначки й напишіть мені перед наступним кроком.

| № | Крок | Що робить | Чи змінює production |
|---|------|-----------|----------------------|
| 1 | `backup` | Повний експорт Firestore в сховище проєкту | Ні (лише копія) |
| 2 | `migrate-dry-run` | Пробний прогін: перевіряє всіх гравців, нічого не пише ні у Firestore, ні у файли. У журнал виводить знеособлений звіт («гравець №N», без UID, нікнеймів і балансів окремих гравців): скільки гравців, скільки карток і яких, суми ресурсів і список проблем. Завершується помилкою, якщо `migrate-apply` було б заблоковано. Заодно перевіряє, що вхід без ключа працює | Ні |
| 3 | `deploy-functions` | Спершу показує наявні функції, потім публікує **лише** тринадцять названих: `initPlayer`, `gameAction`, `heartbeat`, `openBankAccount`, `bankTransfer`, `bankDeposit`, `labAction`, `deleteAccount`, `adminAction`, `adminBot`, `marketTick`, `marketClock`, `hourlyPodium`. Без `--force`. Також перезаписує завдання розкладу `hourlyPodium` значеннями з коду (1.5); `marketClock` (щохвилини; єдиний, хто рухає курс: кожні 10 с, поки хтось у грі, і раз на 5 хвилин, коли нікого немає; з 01:00 до 07:00 за Києвом без гравців — раз на годину) отримує власне завдання `firebase-schedule-marketClock-europe-west1` за тим самим правилом. Повторюйте для кожного нового коміту зі змінами в `functions/` | Так, додає й оновлює ці тринадцять і завдання розкладу; видалити нічого не може |
| 3б | `set-image-cleanup` (необов'язково) | Автоматичне видалення старих образів збирання функцій через 7 днів | Лише налаштування Artifact Registry |
| 4 | `deploy-rules` | Публікує правила. **Перед цим попередьте друзів, що гра на паузі** | Так: старий сайт більше не зможе зберігати |
| 5 | `migrate-apply` | Спершу перевіряє **всіх** гравців. Якщо знайдено хоч одну проблему чи розбіжність із каталогом карток, завершується без жодного запису. Інакше мігрує гравців по одному (у транзакції на свіжому документі з повторною перевіркою) і робить перший повний знімок Подіуму. Будь-яка помилка зупиняє міграцію, решта гравців не чіпається. Нічого не видаляє | Так, змінює документи гравців |
| 6 | Злити Pull Request `server-migration` у `main` | Публікує новий сайт | Так |
| 7 | `migrate-apply` ще раз | Підхоплює можливі залишки | Ідемпотентний |

**Порядок кроків 3–7 і чому він такий** (нічого з цього не запускається само):
- **Функції (3) перед усім іншим.** Старий сайт їх не викликає, тож розгортання нічого не ламає. Нова версія сайту працює лише з розгорнутими функціями, причому з того самого коміту: після будь-якого нового коміту зі змінами в `functions/` повторіть крок 3 для останнього SHA до публікації сайту.
- **Правила (4) перед міграцією (5).** Після правил старий клієнт (навіть застаріла вкладка) більше не може записати документ гравця. Якби міграція йшла першою, старий клієнт міг би затерти щойно мігровані дані.
- **Міграція (5) перед публікацією сайту (6).** Вона перевіряє всіх гравців наперед і за будь-якої проблеми нічого не пише, тож проблема виявиться до того, як хтось зайде в нову версію.
- **Публікація сайту (6) останньою.** Це злиття Pull Request у `main`. Зачекайте на успішний запуск «pages build and deployment» на вкладці Actions, а гравцям скажіть оновити сторінку (Ctrl+F5 або повторне відкриття вкладки).
- **Пауза.** Між кроками 4 і 6 гра зберігати не може. Тримайте це вікно в кілька хвилин і попередьте друзів заздалегідь.
- **Курс валют** (`market/exchangeRate`, `market/blueExchangeRate`) лишається на клієнті, його ці кроки не чіпають.

Від випадкового запуску захищають: запуск із `main`, ваш власний акаунт, збіг поля confirm і повний SHA коміту з історії `server-migration` або `main`; Google ще й перевіряє токен за умовою з кроку 1.3. Ручне схвалення додається до цього лише після налаштування Required reviewers (розділ 2).

### Адмін-акаунт

`admin-dry-run` і `admin-apply` роблять із наявного гравця адмін-акаунт власника. Нікнейм впишіть у поле **nickname**. Спершу запустіть `admin-dry-run`: він лише показує, що зміниться. Що саме отримує акаунт, записано в `GIFT` файлу `scripts/admin-account.js`:

- ₴, CRYP і Blue у Банку та Сховищі (не менше за вказані суми), Bitc не змінюється;
- усі клітинки трьох полів і чотири картки CRYP BANK безкоштовно;
- лабораторія, п'ять станків і мультистанок 5 рівня;
- 15 деталей і 4 власні карти на складі для перевірки Аукціону, без карт Bitc;
- запис у `labConfig/access.hidden`: акаунта немає на Подіумі й у курсі Bitc.

Повторний запуск додає лише те, чого бракує: витрачені гроші, деталі й карти поповнюються знову до цих кількостей. Нічого не забирає й не видаляє. Журнал публічний: UID, номерів карток і балансів у ньому немає, але нікнейм із поля запуску видно.

### Адміністратори гри

`admin-grant` робить із наявного гравця адміністратора гри, `admin-revoke` знімає це, `admin-list` показує лише кількості. Нікнейм впишіть у поле **nickname** (для `admin-list` лишіть порожнім). Кроки міняють одне поле `admins` у `adminConfig/main` (`scripts/admin-roles.js`); дані гравця не чіпаються зовсім.

Адміністратор отримує консоль (`admin.html`): бачить усіх гравців, може блокувати й видаляти їх, нараховувати кошти й тримати Аукціон і Ринок монет непустими. Докладно — у [ADMIN.md](ADMIN.md). Далі консоль уміє надавати й знімати адміна сама, тож ці кроки потрібні для **першого** адміністратора й на випадок, якщо доступ до консолі колись загубиться.

Чого кроки не роблять: не дають адміна акаунту, якого немає; не знімають останнього адміністратора (інакше консоль зачинилась би для всіх); не друкують UID — журнал CI публічний, у ньому видно лише нікнейм із поля запуску й кількість адміністраторів. Надання адміна заодно знімає бан із цього акаунта.

### Доступ до лабораторії

`lab-open` показує лабораторію всім гравцям, `lab-close` знову лишає її тільки тестувальникам. Обидва кроки міняють одне поле `open` у `labConfig/access` (`scripts/lab-access.js`): списки `testers` і `hidden` та дані гравців лишаються як є, куплені лабораторії не зникають. Поле **nickname** порожнє. Сервер бере зміну до хвилини, гравець бачить її після оновлення сторінки. Журнал показує лише стан до й після, без UID.

## 5. Захист від видалення

Перевірено за кодом Firebase CLI 15.37.0 (версія в workflow зафіксована):
- **Видалення функцій.** Якщо в production є функція, якої немає в коді, `firebase deploy` її видаляє. Без `--force` і без людини, яка відповідає на запит, видалення не відбувається: у неінтерактивному режимі CLI зупиняється з помилкою «Aborting because deletion cannot proceed in non-interactive mode». Єдиний обхід, який я знайшов у коді, це `--force`. Параметр `--non-interactive` його не обходить.
- **Розгортання лише названих функцій.** Workflow передає `--only` зі списком з одинадцяти функцій, тож план розгортання не містить жодної іншої функції, і вони не можуть опинитися в списку на видалення. Перед розгортанням скрипт `scripts/check-deploy-functions.js` завантажує справжній `functions/index.js` і перевіряє, що цей список збігається з функціями, які код експортує (з позначкою Firebase SDK; допоміжні експорти не рахуються). Пропущена, зайва, дубльована чи помилково записана назва зупиняє розгортання. Далі виводиться перелік наявних функцій проєкту (лише назви; репозиторій публічний, тож лог теж).
- **`--force` у workflow.** Єдиний випадок: необов'язковий крок `set-image-cleanup` (див. вище), де прапорець лише пропускає підтвердження створення політики очищення образів.
- **Дані.** Скрипт міграції не має жодного виклику видалення; пробний прогін (`migrate-dry-run`) нічого не пише у Firestore і не створює жодних файлів, а звіт у журналі не містить UID, нікнеймів чи балансів окремих гравців (репозиторій і журнали публічні; резервні копії гравців і звіти ніколи не завантажуються як artifacts). Основна резервна копія — повний експорт Firestore (`backup`), який залишається в Google Cloud. `migrate-apply` спершу перевіряє всіх гравців і за будь-якої проблеми не пише нічого; інакше лише робить `set` з `merge` у документи гравців, які ще не мігровані, у транзакції на свіжому документі з повторною перевіркою; єдиний інший запис це знімок `podium/current`. Для `deploy-functions`, `migrate-dry-run` і `migrate-apply` серверні тести (`npm test`) запускаються до видачі будь-яких доступів до Google; `backup`, `set-image-cleanup` і `deploy-rules` тестів не запускають. Експорт Firestore створює нову теку з часовою міткою і нічого не перезаписує. `deploy-rules` замінює набір правил і додає складені індекси з `firestore.indexes.json` (без `--force` наявні індекси не видаляються), дані не змінює. Новий індекс будується кілька хвилин; до того сервер читає історію переказів повністю (повільніше, але працює).
- **Відкат правил.** Старі правила лежать у комітах `main`, зроблених до злиття Pull Request `server-migration` (крок 6): запустіть `deploy-rules`, а в `commit_sha` вкажіть повний SHA такого коміту (я назву його), а в **rules_rollback** впишіть `rollback`. Без цього `guard` відхилить старий коміт; з цим полем він приймає лише `deploy-rules` і лише коміт з історії `main`, старіший за мінімум із розділу 4. Після кроку 6 останній коміт `main` уже містить нові правила.
- **Очікуване повідомлення.** Якщо політика очищення образів ще не налаштована, наприкінці `deploy-functions` CLI покаже `Functions successfully deployed but could not set up cleanup policy` і запуск завершиться червоним (`exit code 1`), хоча функції вже розгорнуті. Це не помилка розгортання: так було під час першого розгортання 27.11. Виконайте необов'язковий `set-image-cleanup` (або налаштуйте політику в Artifact Registry іншим способом), і наступний `deploy-functions` завершиться зеленим, без цього повідомлення.

## 6. Типові помилки й що робити
Тут зібрані помилки першого розгортання 27.11, повідомлення перевірки списку функцій, очікувані попередження й ситуація з розкладом. Журнал запуску відкривається на вкладці **Actions** → запуск → завдання → крок **Run the step**. Якщо червоним є інший крок або завдання `guard`, причина в його власному журналі.

Перед `deploy-functions` workflow звіряє `DEPLOY_ONLY` з функціями в коді. Якщо перевірка не пройшла, жодна команда Firebase не виконується, повний вивід лишається в журналі, а повідомлення про помилку має один із трьох виглядів (перші три рядки таблиці). 27.11 старий workflow на будь-який такий збій писав `DEPLOY_ONLY does not match…`.

| Що у журналі | Причина | Що робити |
|---|---|---|
| `DEPLOY_ONLY does not match the functions in functions/index.js: …` | списки не збігаються: функція є в коді, але її немає в `DEPLOY_ONLY`, або навпаки. Тут же може бути названо неправильний запис у списку | звірте назви з повідомлення: `DEPLOY_ONLY` у workflow (`main`) і експорти `functions/index.js` коміту `commit_sha`. Перевірте, чи це правильний коміт |
| `The function list check failed: …` | перевірка знайшла іншу проблему, наприклад дубль, зайву кому в `DEPLOY_ONLY` або групу функцій у коді | виправте те, що названо після двокрапки |
| `The function list check could not run (exit code N): … The lists were not compared.` | скрипт перевірки не завершив роботу (помилка під час завантаження коду, відсутній модуль чи файл); списки не порівнювалися | прочитайте повний вивід вище. Якщо замість причини написано `see the output above`, вона лише там. Перевірте, що `commit_sha` з `main` (або, на час міграції, з `server-migration`) |
| `This commit is too old for …` | коміт у `commit_sha` не є `69a4ff98e4418ed4947538d44573c119bda3965f` чи зробленим поверх нього | візьміть правильний SHA (розділ 4). Для відкату правил див. розділ 5 |
| `FirebaseAppError: Invalid contents in the credentials file` | старий код `functions/index.js` запускав Admin SDK під час завантаження, а вхід без ключа дає файл типу `external_account`, який Admin SDK 12 не читає | виправлено в коді (коміт `fb1666c` і новіші в `server-migration`). Вкажіть у `commit_sha` SHA, дозволений для кроку (розділ 4) |
| `Missing permissions required for functions deploy. You must have permission iam.serviceAccounts.ActAs on service account …` | `firebase-deployer` не має права `actAs` на названому акаунті | видайте **Service Account User** `firebase-deployer` лише на цьому акаунті (1.2), а не на весь проєкт |
| `Permissions denied enabling cloudbilling.googleapis.com` | розгортальник сам не може вмикати API | увімкніть API з посилання в 1.1 (воно вже містить `cloudbilling`) |
| `Functions successfully deployed but could not set up cleanup policy …` | політика очищення образів збирання ще не створена; функції вже розгорнуті | див. розділ 5 і `set-image-cleanup` |
| `403` у журналі сервісу `hourlypodium` або `Подіум` не оновлюється | немає ролі Cloud Run Invoker у акаунта розкладу | див. 1.5 |
| попередження `package.json indicates an outdated version of firebase-functions` | у `functions/package.json` стоїть старіша основна версія `firebase-functions` | не блокує розгортання; оновлення основної версії робиться окремо й після перевірки, а не під час розгортання |
| попередження `extensions: missing required API firebaseextensions.googleapis.com` і `Failed to fetch the list of extensions` | CLI хоче перевірити розширення Firebase | безпечне; зникає після ввімкнення API з 1.1 |

Якщо помилка не з цього переліку, надішліть текст помилки: я назву одну конкретну роль чи дію (не Editor і не Firebase Admin).

## 7. Після завершення
Міграцію завершено (див. «Стан» на початку), тож тепер:

- **Сервісні акаунти й змінні залишаються.** Власник вирішив не видаляти `firebase-migrator`, `firebase-deployer`, пул `github`, змінні `GCP_WIF_PROVIDER`, `GCP_DEPLOYER_SA`, `GCP_MIGRATOR_SA` і середовище `production`. `firebase-migrator` потрібен лише крокам `migrate-dry-run` і `migrate-apply`; вони більше не потрібні, але лишаються доступними на випадок повторної перевірки даних.
- Без `firebase-deployer`, пулу `github`, змінних `GCP_WIF_PROVIDER` і `GCP_DEPLOYER_SA` та середовища `production` не працюватимуть `deploy-functions`, `deploy-rules` і `backup`, тобто оновлювати функції й правила стане неможливо.
- **Не видаляйте** роль Cloud Run Invoker для акаунта розкладу на сервісі `hourlypodium` і саме завдання Cloud Scheduler (див. 1.5): без них Подіум перестане оновлюватися.
- **Ручне схвалення (Required reviewers) свідомо вимкнене** для автономного деплою (див. примітку на початку). Розділ 2 описує, як його ввімкнути, якщо власник колись вирішить інакше.
- Резервну копію з кроку `backup` у бакеті `cryp-togame-firestore-backups` варто зберігати, доки не переконаєтеся, що з даними гравців усе гаразд.

## Джерела
- [GitHub: OIDC claims (`workflow_ref`, `job_workflow_ref`, `ref`, `event_name`, `environment`)](https://docs.github.com/en/actions/reference/security/oidc)
- [google-github-actions/auth](https://github.com/google-github-actions/auth)
- [Cloud Run functions: IAM](https://docs.cloud.google.com/functions/docs/concepts/iam) і [усунення проблем (акаунт збирання, `actAs`)](https://docs.cloud.google.com/functions/docs/troubleshooting)
- [Ролі Cloud Run](https://docs.cloud.google.com/run/docs/reference/iam/roles) і [ролі Cloud Functions](https://docs.cloud.google.com/functions/docs/reference/iam/roles)
- [Firebase Rules: ролі](https://docs.cloud.google.com/iam/docs/roles-permissions/firebaserules)
- [Firestore IAM](https://docs.cloud.google.com/firestore/native/docs/security/iam) і [експорт/імпорт](https://docs.cloud.google.com/firestore/native/docs/manage-data/export-import)
- [Firebase CLI: код розгортання функцій (`prompts.ts`, `planner.ts`, `release/index.ts`)](https://github.com/firebase/firebase-tools/tree/v15.37.0/src/deploy/functions)
- [Firebase CLI: завдання розкладу (`gcp/cloudscheduler.ts`)](https://github.com/firebase/firebase-tools/blob/v15.37.0/src/gcp/cloudscheduler.ts)
- [GitHub: правила захисту середовищ (Required reviewers)](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments)
- [Eventarc: контроль доступу](https://docs.cloud.google.com/eventarc/docs/access-control)
- [Cloud Run: доступ на рівні окремого сервісу (`roles/run.invoker`)](https://docs.cloud.google.com/run/docs/securing/managing-access)
- [Cloud Scheduler: автентифікація HTTP-цілей (токен OIDC, audience)](https://docs.cloud.google.com/scheduler/docs/http-target-auth)
