# Структура базы

Сообщения и дружба никогда не удаляются физически. Удаление только помечает запись.

## Таблица messages

| Поле | Что значит |
|---|---|
| id | номер сообщения |
| sender_id | кто отправил (users.id) |
| receiver_id | кому отправлено (users.id) |
| conversation_key | ключ переписки, всегда «меньший-больший», например `3-7` |
| text | текст сообщения |
| created_at | время отправки (UTC) |
| read_at | время прочтения получателем |
| hidden_by_sender | 1, если отправитель скрыл переписку у себя |
| hidden_by_receiver | 1, если получатель скрыл переписку у себя |
| recalled_at | время отзыва («удалить у всех»), NULL если не отозвано |

## Таблица friendships

| Поле | Что значит |
|---|---|
| user_a, user_b | пара пользователей, user_a всегда меньше user_b |
| hidden_for_a | 1, если пользователь user_a скрыл чат с собеседником |
| hidden_for_b | 1, если пользователь user_b скрыл чат с собеседником |

## Таблица attachments

Файлы, привязанные к сообщению (`message_id`). Файл на диске тоже не удаляется.

## Примеры фильтров

Все сообщения между двумя пользователями (1 и 7):
    SELECT * FROM messages WHERE conversation_key = '1-7' ORDER BY id;

Сообщения, которые пользователь 7 отправил пользователю 1:
    SELECT * FROM messages WHERE sender_id = 7 AND receiver_id = 1;

Непрочитанные сообщения для пользователя 1:
    SELECT * FROM messages WHERE receiver_id = 1 AND read_at IS NULL AND recalled_at IS NULL;

Отозванные сообщения (для проверки и архива):
    SELECT * FROM messages WHERE recalled_at IS NOT NULL;

Скрытые переписки:
    SELECT * FROM messages WHERE hidden_by_sender = 1 OR hidden_by_receiver = 1;
