import "@typespec/http";

using TypeSpec.Http;

// Operation names become operationIds, and so the SDK function names (listEventTypes)
@service(#{ title: "Запись на звонок" })
@route("/api")
namespace CallBooking;

@doc("Ошибка API. Клиент выбирает ветку по code, message — для тех, кто вызывает API напрямую.")
model ApiError {
  code: string;
  message: string;

  @doc("Только у validation_failed: имя поля JSON → текст ошибки.")
  fields?: Record<string>;
}

@doc("Тело не JSON или у поля неверный тип: code bad_request.")
model BadRequest {
  @statusCode _: 400;
  @body body: ApiError;
}

@doc("Ошибки полей: code validation_failed, все поля разом в fields. У записи 422 ещё и slot_unavailable: начало не даёт слота.")
model ValidationFailed {
  @statusCode _: 422;
  @body body: ApiError;
}

@doc("Тип события с таким id не найден: code not_found.")
model NotFound {
  @statusCode _: 404;
  @body body: ApiError;
}

model EventType {
  @doc("Slug: строчные латинские буквы и цифры, дефис только между ними. Пробелы по краям обрезаются.")
  @pattern("^[a-z0-9]+(-[a-z0-9]+)*$")
  @maxLength(50)
  id: string;

  @doc("Пробелы по краям обрезаются, длина считается после обрезки.")
  @minLength(1)
  @maxLength(100)
  title: string;

  @doc("Пробелы по краям обрезаются, длина считается после обрезки. Переносы строк сохраняются.")
  @minLength(1)
  @maxLength(500)
  description: string;

  @minValue(5)
  @maxValue(1260)
  durationMinutes: int32;
}

@doc("Типы событий в порядке создания.")
@route("/event-types")
@get
op listEventTypes(): EventType[];

@doc("Создаёт тип события. Повтор id — ошибка поля id, а не конфликт.")
@route("/event-types")
@post
op createEventType(@body body: EventType): {
  @statusCode _: 201;
  @body body: EventType;
} | BadRequest | ValidationFailed;

@route("/event-types/{id}")
@get
op getEventType(@path id: string): EventType | NotFound;

@doc("Интервал под тип события. Время — в поясе владельца, например 2026-12-15T09:00:00-05:00.")
model Slot {
  start: offsetDateTime;
  `end`: offsetDateTime;

  @doc("false — слот пересекается с записью любого типа.")
  free: boolean;
}

@doc("День окна записи по дате владельца. У нерабочего дня slots пуст.")
model Day {
  date: plainDate;

  @doc("Слоты по началу; слотов, которые уже начались, нет.")
  slots: Slot[];
}

@doc("14 дней окна записи, первый — сегодня по дате владельца.")
@route("/event-types/{id}/slots")
@get
op listSlots(@path id: string): Day[] | NotFound;

@doc("Слот пересекается с записью любого типа: code conflict.")
model Conflict {
  @statusCode _: 409;
  @body body: ApiError;
}

@doc("Данные гостя и выбранный слот. Пробелы по краям полей обрезаются, длина считается после обрезки.")
model BookingInput {
  @doc("Начало слота из окна записи, с любой поправкой RFC 3339. Не начало слота — code slot_unavailable.")
  start: offsetDateTime;

  @minLength(1)
  @maxLength(100)
  name: string;

  @doc("Домен не меньше чем из двух частей; кириллица не принимается, регистр сохраняется.")
  @maxLength(254)
  @pattern("^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$")
  email: string;

  @doc("Необязательный телефон. Пустой или из одних пробелов считается отсутствующим. Пробелы по краям обрезаются, длина считается после обрезки.")
  @maxLength(30)
  phone?: string;

  @doc("Пустой или из одних пробелов считается отсутствующим.")
  @maxLength(500)
  comment?: string;
}

@doc("Запись: слот, занятый гостем. Время — в поясе владельца.")
model Booking {
  start: offsetDateTime;
  `end`: offsetDateTime;
  eventType: EventType;
  name: string;
  email: string;

  @doc("Нет телефона — нет поля.")
  phone?: string;

  @doc("Нет комментария — нет поля.")
  comment?: string;
}

@doc("Записывает гостя на слот типа события. Пересечение с записью любого типа — conflict; начало не из окна записи — slot_unavailable.")
@route("/event-types/{id}/bookings")
@post
op createBooking(@path id: string, @body body: BookingInput): {
  @statusCode _: 201;
  @body body: Booking;
} | BadRequest | NotFound | Conflict | ValidationFailed;

@doc("Записи всех типов, которые ещё не закончились по часам сервера, ближайшая первой. Рабочее время их не отбирает.")
@route("/upcoming-bookings")
@get
op listUpcomingBookings(): Booking[];

enum Weekday {
  mon,
  tue,
  wed,
  thu,
  fri,
  sat,
  sun,
}

model WorkingTimeInput {
  @doc("Рабочие дни, хотя бы один. Порядок любой, повторы сводятся к одному дню; в ответе дни идут с понедельника.")
  days: Weekday[];

  @doc("Начало рабочих часов: от 03:00 до 23:30, минуты :00 или :30.")
  @pattern("^([01][0-9]|2[0-3]):[0-5][0-9]$")
  from: string;

  @doc("Конец рабочих часов: позже from, не позже 24:00 (конец суток), минуты :00 или :30.")
  @pattern("^(([01][0-9]|2[0-3]):[0-5][0-9]|24:00)$")
  `to`: string;
}

@doc("Рабочее время владельца: одни часы на все рабочие дни, в его часовом поясе.")
model WorkingTime {
  ...WorkingTimeInput;

  @doc("Часовой пояс владельца, всегда America/New_York.")
  timeZone: string;
}

@route("/working-time")
@get
op getWorkingTime(): WorkingTime;

@doc("Заменяет рабочее время. Неизвестный день в days — bad_request.")
@route("/working-time")
@put
op updateWorkingTime(@body body: WorkingTimeInput): WorkingTime | BadRequest | ValidationFailed;
