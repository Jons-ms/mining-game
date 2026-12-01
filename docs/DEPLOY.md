# Розгортання серверної версії CRYP Mining (без терміналу і без ключів)

Усе виконує GitHub Actions. Вам потрібні лише кліки в браузері. **JSON-ключів немає**: Google пускає workflow через GitHub OIDC (Workload Identity Federation), і лише якщо в токені одночасно збігаються репозиторій, файл workflow у `main`, гілка запуску, тип події та середовище `production`, яке ви схвалюєте вручну.

> Ролі нижче звірені з документацією Google (посилання в кінці). Частину прав (Cloud Scheduler, Pub/Sub, Eventarc) документація описує лише побічно, тож вони позначені «не підтверджено». Якщо перший запуск покаже `permission denied`, надішліть мені текст помилки: я назву одну конкретну роль, яку додати (не Editor і не Firebase Admin).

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
| Cloud Scheduler Admin (`roles/cloudscheduler.admin`) | Firebase CLI створює й оновлює завдання розкладу для `hourlyPodium`. У цьому проєкті завдання налаштоване вручну (1.5), тож роль потрібна лише для розгортання, а не для щоденної роботи розкладу | не підтверджено |
| Pub/Sub Editor (`roles/pubsub.editor`) | можливо потрібна, якщо CLI створює тему для розкладу. У завданні, налаштованому вручну (1.5), тема не використовується: воно викликає сервіс напряму | не підтверджено |
| Firebase Rules Admin (`roles/firebaserules.admin`) | `firebaserules.rulesets.create/get/list/delete`, `releases.create/get/list/update` | підтверджено |
| Firebase Viewer (`roles/firebase.viewer`) | читання конфігурації проєкту | з практики |
| Service Usage Consumer (`roles/serviceusage.serviceUsageConsumer`) | користування увімкненими API | підтверджено |
| Cloud Datastore Import Export Admin (`roles/datastore.importExportAdmin`) | `datastore.databases.export/import`, операції. Права на документи не дає | підтверджено |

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

   Тобто токен видається лише цьому репозиторію, цьому файлу workflow з `main`, лише для запуску з `main`, лише для ручного запуску (`workflow_dispatch`) і лише для завдання в середовищі `production` (воно стартує тільки після вашого схвалення).
5. **Save**.

### 1.4 Дозвіл workflow діяти від імені акаунтів
Для **кожного** з двох акаунтів: відкрийте його → вкладка **Principals with access** → **Grant access** → New principals:
`principalSet://iam.googleapis.com/projects/PROJECT_NUMBER/locations/global/workloadIdentityPools/github/attribute.environment/production`
(підставте номер проєкту) → роль **Workload Identity User** (`roles/iam.workloadIdentityUser`) → Save.

### 1.5 Розклад `hourlyPodium` у Cloud Scheduler (стан: налаштований і працює)
Функція `hourlyPodium` раз на годину перебудовує Подіум (документ `podium/current`). Вона не викликається грою: її запускає завдання Cloud Scheduler, яке надсилає HTTP-запит на сервіс Cloud Run `hourlypodium` з підписаним токеном (OIDC). У цьому проєкті завдання створене вручну, має статус **Enabled**, і перший запуск пройшов успішно. Параметри, які мають бути в завданні:

| Параметр | Значення |
|---|---|
| Регіон завдання | `europe-west1` |
| Ціль | HTTP, метод `POST`, URL сервісу `hourlypodium` (див. нижче) |
| Автентифікація | токен **OIDC**, сервісний акаунт `PROJECT_NUMBER-compute@developer.gserviceaccount.com` |
| Audience | той самий URL сервісу, без зайвих символів |
| Розклад | `0 * * * *` (на початку кожної години) |
| Часовий пояс | `Europe/Kyiv` |

У коді (`functions/index.js`) розклад записаний як `every 60 minutes`, тобто з тією самою частотою (раз на годину). Розклад у самому завданні керує реальним запуском.

**Дозвіл на виклик** (потрібен, інакше завдання отримає `403`): сервісний акаунт завдання має мати роль **Cloud Run Invoker** (`roles/run.invoker`) **лише на сервісі `hourlypodium`**, а не на всьому проєкті і без «Allow unauthenticated». У консолі: [Cloud Run](https://console.cloud.google.com/run?project=cryp-togame) → `hourlypodium` → вкладка **Security** (у новому інтерфейсі **Permissions**) → **Grant access** → акаунт завдання, роль **Cloud Run Invoker**. Те саме командою (Cloud Shell під вашим акаунтом власника):

```
gcloud run services add-iam-policy-binding hourlypodium \
  --project=cryp-togame --region=europe-west1 \
  --member="serviceAccount:PROJECT_NUMBER-compute@developer.gserviceaccount.com" \
  --role="roles/run.invoker"
```

**Як перевірити** (замініть `JOB_NAME` на назву завдання зі списку; кожна команда лише читає, крім останньої, яка один раз запускає функцію):
```
gcloud run services describe hourlypodium --project=cryp-togame --region=europe-west1 --format="value(status.url)"
gcloud run services get-iam-policy hourlypodium --project=cryp-togame --region=europe-west1
gcloud scheduler jobs list --project=cryp-togame --location=europe-west1
gcloud scheduler jobs describe JOB_NAME --project=cryp-togame --location=europe-west1
gcloud scheduler jobs run JOB_NAME --project=cryp-togame --location=europe-west1
```
Очікувано: у політиці сервісу є ваш акаунт завдання з роллю `roles/run.invoker`; у `describe` стан `ENABLED`, відповідні URL, метод, розклад і `oidcToken` з тим самим audience; після запуску в [Firestore](https://console.firebase.google.com/project/cryp-togame/firestore) оновлюється поле `updatedAt` у `podium/current`, а в журналі сервісу немає відповіді `403`.

Якщо не хочете користуватися Cloud Shell, те саме видно в консолі: [Cloud Scheduler](https://console.cloud.google.com/cloudscheduler?project=cryp-togame) (завдання, його стан і кнопка **Force run**) та Cloud Run → `hourlypodium` → **Security**.

**Після кожного `deploy-functions`** переконайтеся командою `scheduler jobs list`, що завдання лишилося одне, увімкнене і з тими самими параметрами. Firebase CLI керує розкладом `onSchedule`-функції сам і може створити власне завдання з назвою `firebase-schedule-hourlyPodium-europe-west1`. Якщо ви бачите два завдання, Подіум перебудовуватиметься двічі на годину. Це безпечно (документ просто перезаписується), але зайве: залиште одне. Якщо після розгортання зник дозвіл Invoker, поверніть його командою вище.

## 2. Налаштування GitHub (одноразово, ≈ 5 хвилин)

1. [Settings → Environments](https://github.com/Jons-ms/mining-game/settings/environments) → **New environment** → назва `production` → **Configure environment**:
   - **Required reviewers**: додайте себе (`Jons-ms`). **Prevent self-review не вмикайте**, інакше ви не зможете схвалити власний запуск.
   - **Deployment branches and tags** → *Selected branches and tags* → додайте `main`.
   - **Save protection rules**.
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
| `deploy-functions` | `firebase-deployer` | Cloud Functions Developer (у т.ч. `functions.list` для перегляду наявних функцій); Cloud Run Admin; Cloud Scheduler Admin; Pub/Sub Editor; Firebase Viewer; Service Usage Consumer; Service Account User на двох акаунтах (appspot і compute, див. 1.2); увімкнені наперед API з 1.1 (зокрема `cloudbilling`) |
| `set-image-cleanup` (необов'язковий) | `firebase-deployer` | Artifact Registry Repository Administrator лише на репозиторії функцій (див. нижче) |
| `deploy-rules` | `firebase-deployer` | Firebase Rules Admin; Firebase Viewer |
| `migrate-apply` | `firebase-migrator` | Cloud Datastore User |

## 4. Як запускати кожен крок

1. [Actions](https://github.com/Jons-ms/mining-game/actions) → **Deploy Firebase** → **Run workflow** (гілка запуску має бути `main`).
2. Поля: **Step to run** — крок; **confirm** — впишіть ту саму назву кроку (захист від випадкового запуску); **commit_sha** — повні 40 символів SHA коміту, який ви перевірили. Назва гілки не приймається: код фіксується на одному коміті, тож між вашою перевіркою і запуском він змінитися не може. SHA я називаю в кожній відповіді; звірте його на вкладці **Commits** відповідного Pull Request. Коміт має бути в історії `server-migration` або `main` цього репозиторію, інакше запуск зупиниться ще до запиту на схвалення.
3. Відкрийте запуск. Перед схваленням завдання `guard` вже показало SHA, тему коміту і посилання на нього (також у **Summary** запуску). Жовте повідомлення **Review deployments** → поставте галочку `production` → **Approve and deploy**, лише якщо SHA збігається з перевіреним вами. До схвалення жодних доступів до Google немає.
4. Дочекайтеся зеленої позначки й напишіть мені перед наступним кроком.

| № | Крок | Що робить | Чи змінює production |
|---|------|-----------|----------------------|
| 1 | `backup` | Повний експорт Firestore в сховище проєкту | Ні (лише копія) |
| 2 | `migrate-dry-run` | Пробний прогін: перевіряє всіх гравців, нічого не пише ні у Firestore, ні у файли. У журнал виводить знеособлений звіт («гравець №N», без UID, нікнеймів і балансів окремих гравців): скільки гравців, скільки карток і яких, суми ресурсів і список проблем. Завершується помилкою, якщо `migrate-apply` було б заблоковано. Заодно перевіряє, що вхід без ключа працює | Ні |
| 3 | `deploy-functions` | Спершу показує наявні функції, потім публікує **лише** п'ять названих: `initPlayer`, `gameAction`, `heartbeat`, `openBankAccount`, `hourlyPodium`. Без `--force`. Повторюйте для кожного нового коміту зі змінами в `functions/` | Так, додає й оновлює ці п'ять; видалити нічого не може |
| 3б | `set-image-cleanup` (необов'язково) | Автоматичне видалення старих образів збирання функцій через 7 днів | Лише налаштування Artifact Registry |
| 4 | `deploy-rules` | Публікує правила. **Перед цим попередьте друзів, що гра на паузі** | Так: старий сайт більше не зможе зберігати |
| 5 | `migrate-apply` | Спершу перевіряє **всіх** гравців. Якщо знайдено хоч одну проблему чи розбіжність із каталогом карток, завершується без жодного запису. Інакше мігрує гравців по одному (у транзакції на свіжому документі з повторною перевіркою) і робить перший знімок Подіуму. Будь-яка помилка зупиняє міграцію, решта гравців не чіпається. Нічого не видаляє | Так, змінює документи гравців |
| 6 | Злити Pull Request `server-migration` у `main` | Публікує новий сайт | Так |
| 7 | `migrate-apply` ще раз | Підхоплює можливі залишки | Ідемпотентний |

**Порядок кроків 3–7 і чому він такий** (нічого з цього не запускається само):
- **Функції (3) перед усім іншим.** Старий сайт їх не викликає, тож розгортання нічого не ламає. Нова версія сайту працює лише з розгорнутими функціями, причому з того самого коміту: після будь-якого нового коміту зі змінами в `functions/` повторіть крок 3 для останнього SHA до публікації сайту.
- **Правила (4) перед міграцією (5).** Після правил старий клієнт (навіть застаріла вкладка) більше не може записати документ гравця. Якби міграція йшла першою, старий клієнт міг би затерти щойно мігровані дані.
- **Міграція (5) перед публікацією сайту (6).** Вона перевіряє всіх гравців наперед і за будь-якої проблеми нічого не пише, тож проблема виявиться до того, як хтось зайде в нову версію.
- **Публікація сайту (6) останньою.** Це злиття Pull Request у `main`. Зачекайте на успішний запуск «pages build and deployment» на вкладці Actions, а гравцям скажіть оновити сторінку (Ctrl+F5 або повторне відкриття вкладки).
- **Пауза.** Між кроками 4 і 6 гра зберігати не може. Тримайте це вікно в кілька хвилин і попередьте друзів заздалегідь.
- **Курс валют** (`market/exchangeRate`, `market/blueExchangeRate`) лишається на клієнті, його ці кроки не чіпають.

Випадково запустити розгортання чи міграцію неможливо: потрібні запуск із `main`, ваш власний акаунт, збіг поля confirm, повний SHA коміту з історії `server-migration` або `main` і ваше схвалення, а Google ще й перевіряє токен за умовою з кроку 1.3.

## 5. Захист від видалення

Перевірено за кодом Firebase CLI 15.37.0 (версія в workflow зафіксована):
- **Видалення функцій.** Якщо в production є функція, якої немає в коді, `firebase deploy` її видаляє. Без `--force` і без людини, яка відповідає на запит, видалення не відбувається: у неінтерактивному режимі CLI зупиняється з помилкою «Aborting because deletion cannot proceed in non-interactive mode». Єдиний обхід, який я знайшов у коді, це `--force`. Параметр `--non-interactive` його не обходить.
- **Розгортання лише названих функцій.** Workflow передає `--only` зі списком із п'яти функцій, тож план розгортання не містить жодної іншої функції, і вони не можуть опинитися в списку на видалення. Перед розгортанням скрипт `scripts/check-deploy-functions.js` завантажує справжній `functions/index.js` і перевіряє, що цей список збігається з функціями, які код експортує (з позначкою Firebase SDK; допоміжні експорти не рахуються). Пропущена, зайва, дубльована чи помилково записана назва зупиняє розгортання. Далі виводиться перелік наявних функцій проєкту (лише назви; репозиторій публічний, тож лог теж).
- **`--force` у workflow.** Єдиний випадок: необов'язковий крок `set-image-cleanup` (див. вище), де прапорець лише пропускає підтвердження створення політики очищення образів.
- **Дані.** Скрипт міграції не має жодного виклику видалення; пробний прогін (`migrate-dry-run`) нічого не пише у Firestore і не створює жодних файлів, а звіт у журналі не містить UID, нікнеймів чи балансів окремих гравців (репозиторій і журнали публічні; резервні копії гравців і звіти ніколи не завантажуються як artifacts). Основна резервна копія — повний експорт Firestore (`backup`), який залишається в Google Cloud. `migrate-apply` спершу перевіряє всіх гравців і за будь-якої проблеми не пише нічого; інакше лише робить `set` з `merge` у документи гравців, які ще не мігровані, у транзакції на свіжому документі з повторною перевіркою; єдиний інший запис це знімок `podium/current`. Тести (`npm test`) запускаються до видачі будь-яких доступів до Google. Експорт Firestore створює нову теку з часовою міткою і нічого не перезаписує. `deploy-rules` замінює лише набір правил, дані не змінює.
- **Відкат правил.** Старі правила лежать у `main`: запустіть `deploy-rules`, а в `commit_sha` вкажіть повний SHA коміту в `main` зі старими правилами (я назву його).
- **Очікуване повідомлення.** Якщо політика очищення образів ще не налаштована, наприкінці `deploy-functions` CLI покаже `Functions successfully deployed but could not set up cleanup policy` і запуск завершиться червоним (`exit code 1`), хоча функції вже розгорнуті. Це не помилка розгортання: так було під час першого розгортання 27.11. Виконайте необов'язковий `set-image-cleanup` (або налаштуйте політику в Artifact Registry іншим способом), і наступний `deploy-functions` завершиться зеленим, без цього повідомлення.

## 6. Типові помилки й що робити
Перші п'ять рядків — помилки, які справді траплялися під час першого розгортання 27.11; решта — очікувані попередження й ситуація з розкладом. Журнал запуску відкривається на вкладці **Actions** → запуск → завдання → крок **Run the step**.

| Що у журналі | Причина | Що робити |
|---|---|---|
| `FirebaseAppError: Invalid contents in the credentials file` | старий код `functions/index.js` запускав Admin SDK під час завантаження, а вхід без ключа дає файл типу `external_account`, який Admin SDK 12 не читає | виправлено в коді (коміт `fb1666c` і новіші в `server-migration`). Вкажіть у `commit_sha` SHA цього чи новішого коміту |
| `DEPLOY_ONLY does not match the functions in functions/index.js` | це повідомлення workflow друкує після **будь-якого** збою скрипта перевірки, а не лише при справжній розбіжності списків | прочитайте рядки **вище** за нього: там справжня причина (наприклад, перша помилка з цієї таблиці). Якщо ж проблема справді у списках, прямо над повідомленням будуть два різні переліки функцій («exported» і «DEPLOY_ONLY») |
| `Missing permissions required for functions deploy. You must have permission iam.serviceAccounts.ActAs on service account …` | `firebase-deployer` не має права `actAs` на названому акаунті | видайте **Service Account User** `firebase-deployer` лише на цьому акаунті (1.2), а не на весь проєкт |
| `Permissions denied enabling cloudbilling.googleapis.com` | розгортальник сам не може вмикати API | увімкніть API з посилання в 1.1 (воно вже містить `cloudbilling`) |
| `Functions successfully deployed but could not set up cleanup policy …` | політика очищення образів збирання ще не створена; функції вже розгорнуті | див. розділ 5 і `set-image-cleanup` |
| `403` у журналі сервісу `hourlypodium` або `Подіум` не оновлюється | немає ролі Cloud Run Invoker у акаунта розкладу | див. 1.5 |
| попередження `package.json indicates an outdated version of firebase-functions` | у `functions/package.json` стоїть старіша основна версія `firebase-functions` | не блокує розгортання; оновлення основної версії робиться окремо й після перевірки, а не під час розгортання |
| попередження `extensions: missing required API firebaseextensions.googleapis.com` і `Failed to fetch the list of extensions` | CLI хоче перевірити розширення Firebase | безпечне; зникає після ввімкнення API з 1.1 |

Якщо помилка не з цього переліку, надішліть текст помилки: я назву одну конкретну роль чи дію (не Editor і не Firebase Admin).

## 7. Після завершення
Видаліть доступ: у Google Cloud видаліть акаунти `firebase-deployer` і `firebase-migrator` та пул `github` (або лише відкличте роль Workload Identity User). У GitHub можна видалити змінні й середовище `production`.

**Не видаляйте** роль Cloud Run Invoker для акаунта розкладу на сервісі `hourlypodium` і саме завдання Cloud Scheduler (див. 1.5): без них Подіум перестане оновлюватися, а розгортальник для цього не потрібен. Подальші розгортання функцій потребуватимуть `firebase-deployer`, тож видаляйте його лише тоді, коли оновлювати функції більше не плануєте.

## Джерела
- [GitHub: OIDC claims (`workflow_ref`, `job_workflow_ref`, `ref`, `event_name`, `environment`)](https://docs.github.com/en/actions/reference/security/oidc)
- [google-github-actions/auth](https://github.com/google-github-actions/auth)
- [Cloud Run functions: IAM](https://docs.cloud.google.com/functions/docs/concepts/iam) і [усунення проблем (акаунт збирання, `actAs`)](https://docs.cloud.google.com/functions/docs/troubleshooting)
- [Ролі Cloud Run](https://docs.cloud.google.com/run/docs/reference/iam/roles) і [ролі Cloud Functions](https://docs.cloud.google.com/functions/docs/reference/iam/roles)
- [Firebase Rules: ролі](https://docs.cloud.google.com/iam/docs/roles-permissions/firebaserules)
- [Firestore IAM](https://docs.cloud.google.com/firestore/native/docs/security/iam) і [експорт/імпорт](https://docs.cloud.google.com/firestore/native/docs/manage-data/export-import)
- [Firebase CLI: код розгортання функцій (`prompts.ts`, `planner.ts`, `release/index.ts`)](https://github.com/firebase/firebase-tools/tree/v15.37.0/src/deploy/functions)
- [Eventarc: контроль доступу](https://docs.cloud.google.com/eventarc/docs/access-control)
- [Cloud Run: доступ на рівні окремого сервісу (`roles/run.invoker`)](https://docs.cloud.google.com/run/docs/securing/managing-access)
- [Cloud Scheduler: автентифікація HTTP-цілей (токен OIDC, audience)](https://docs.cloud.google.com/scheduler/docs/http-target-auth)
