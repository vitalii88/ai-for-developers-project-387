# AGENTS.md

Инструкции для ИИ-агентов, работающих с этим репозиторием.

## Проект

«Календарь звонков» — учебный проект Хекслета: сервис для бронирования календаря.
Описание программы: <https://ru.hexlet.io/programs/ai-for-developers>

- `backend/` — Go, стандартный `net/http`. Тесты — `go test`, линтер — golangci-lint.
- `frontend/` — React, TypeScript, Vite, Mantine. Тесты — Vitest, линтеры — ESLint и `tsc`.
- Версии всех инструментов закреплены в `mise.toml`.
- Требования к приложению — текст курса в `docs/course-requirements.md`; сверяйтесь с ним перед каждым этапом. Где курс говорит «решите сами» или молчит, запасной источник — ТЗ в `docs/spec.md`. Принятые решения — в карте решений первого проекта, [Issue #8](https://github.com/vitalii88/ai-for-developers-project-386/issues/8). Спецификация приложения — [Issue #44](https://github.com/vitalii88/ai-for-developers-project-386/issues/44), тикеты реализации — её sub-issues.
- Перед работой над интерфейсом смотрите эталон Хекслета: `docs/agents/hexlet.md`.
- `mise run dev` запускает в фоне (mise daemons) бэкенд на `localhost:8080` и фронтенд на `localhost:5173`. `mise daemons stop` останавливает их, `mise daemons logs` показывает вывод.

## Проверки

- `mise run check` запускает все проверки; изменение не готово, пока она не проходит. CI запускает ту же команду на каждый pull request и на push в `main`; push в ветку без PR проверок не запускает.
- `mise run check-image` собирает Docker-образ, запускает его и проверяет ответы; CI запускает его там же (job `image`), а `check` его не включает, потому что нужен Docker. Запускайте перед push, если изменили `Dockerfile` или файлы, которые читает сборка образа: фронтенд, `api/`, бэкенд.
- Сервис Render пока собирает репозиторий первого проекта, поэтому выкатка не публикует изменения отсюда. Когда сервис подключат к этому репозиторию, выкатка останется ручной: после мёржа, который меняет приложение, выкатите его через MCP Render и проверьте `mise run e2e-deployed` (README, раздел «Деплой»).
- `mise run audit` проверяет ссылки и известные уязвимости зависимостей. Ему нужна сеть, а результат меняется без коммитов, поэтому CI запускает его раз в неделю, а не на каждый PR.
- После клонирования один раз выполните `mise run setup`: он ставит Node-инструменты и git-хуки (hk).
- Сообщения коммитов — в формате Conventional Commits (`feat: …`, `fix: …`, `docs: …`); их проверяет commitlint.
- Коммит реализации ссылается на свой тикет: в теле сообщения строка `Refs #<номер тикета>`. Не `Closes`: тикеты закрывает итоговый PR.
- Описание PR заполняем по `.github/pull_request_template.md`, а не по формату скилла `pr`. PR мержим обычным merge-коммитом, поэтому заголовок PR — предложение без `feat:` и `fix:`: он попадает в этот коммит, и release-please записал бы то же изменение в CHANGELOG второй раз. Критерии ревью — в `REVIEW.md`.
- Правила линтеров не отключаем, чтобы провести изменение. Исключение — узкое (один путь и одно правило), с причиной в комментарии и только по решению человека.

## Правила

- Не удаляйте, не переименовывайте и не редактируйте `.github/workflows/hexlet-check.yml` — это автотесты Хекслета: workflow срабатывает на каждый push, а сами тесты идут на ревью проекта (`docs/agents/hexlet.md`). `.github/workflows/README.md` тоже из шаблона Хекслета: его не редактируем.
- Генерируемые пути `api/openapi.yaml`, `frontend/src/client/` и `backend/api/api.gen.go` руками не правим. Меняем контракт `api/main.tsp`, запускаем `mise run generate`, затем правим код обеих сторон. `mise run check` повторяет генерацию и падает, если сгенерированное расходится с контрактом.
- Не переименовывайте репозиторий.
- Отдельную работу ведём в git worktree. Новая ветка появляется только через `git worktree add` (с `-b` или без). Других веток не создавайте (`git branch <имя>`, `git checkout -b`, `git switch -c`) и не переключайтесь на другие (`git switch`, `git checkout <ветка>`) ни в основной рабочей копии, ни внутри worktree.
- Точка входа для агентов — этот файл (детали в `docs/agents/`); `CLAUDE.md` не создаём.

## Agent skills

### Issue tracker

Задачи ведутся в GitHub Issues репозитория `vitalii88/ai-for-developers-project-387`, через `gh` CLI. Задачи и решения первого проекта остались в `vitalii88/ai-for-developers-project-386`. См. `docs/agents/issue-tracker.md`.

### Triage labels

Стандартные метки: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. См. `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` и `docs/adr/` в корне, создаются по мере надобности. См. `docs/agents/domain.md`.
