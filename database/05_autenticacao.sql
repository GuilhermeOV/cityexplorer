-- =====================================================================
-- CityExplorer — 05_autenticacao.sql  (Etapa 7)
-- Senhas de TESTE para os usuários fictícios e um administrador.
-- Senha de todos: teste123  (guardada só como hash bcrypt; nunca em texto)
-- Pode rodar mais de uma vez sem duplicar nada.
-- =====================================================================

UPDATE usuarios
   SET senha_hash = '$2b$10$ot/nhXitPpJhS4EUZ1ARVeZXo8cQ/IM6wdiYRBpq/brWXJS2/sd32'
 WHERE email LIKE '%@teste.local' AND senha_hash = 'hash-ficticio';

INSERT INTO usuarios (nome, email, senha_hash, papel)
VALUES ('Admin Teste', 'admin@teste.local',
        '$2b$10$ot/nhXitPpJhS4EUZ1ARVeZXo8cQ/IM6wdiYRBpq/brWXJS2/sd32', 'admin')
ON CONFLICT (email) DO NOTHING;
