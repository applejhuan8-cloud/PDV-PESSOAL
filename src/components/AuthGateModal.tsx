import React, { useState } from 'react';
import { AuthStatus, Operator } from '../types';
import { ApiClientError, api } from '../services/api';

interface AuthGateModalProps {
  isOpen: boolean;
  authStatus: AuthStatus;
  storeName: string;
  onAuthenticated: (operator: Operator) => void;
}

export const AuthGateModal: React.FC<AuthGateModalProps> = ({
  isOpen,
  authStatus,
  storeName,
  onAuthenticated,
}) => {
  const isBootstrapMode = authStatus.needsBootstrap && !authStatus.hasPasswordUsers;

  const [name, setName] = useState('');
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (isBootstrapMode) {
      if (name.trim().length < 2) {
        setErrorMessage('Informe o nome completo do administrador.');
        return;
      }
      if (!/^[a-zA-Z0-9._-]{3,60}$/.test(login.trim())) {
        setErrorMessage(
          'O login deve ter pelo menos 3 caracteres (apenas letras, números, ponto, traço ou sublinhado).'
        );
        return;
      }
      if (password.length < 6) {
        setErrorMessage('A senha deve ter no mínimo 6 caracteres.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMessage('A confirmação de senha não confere.');
        return;
      }

      setIsSubmitting(true);
      try {
        const res = await api.bootstrapAdmin({
          name: name.trim(),
          login: login.trim().toLowerCase(),
          password,
        });
        setPassword('');
        setConfirmPassword('');
        onAuthenticated(res.operator);
      } catch (err) {
        if (err instanceof ApiClientError) {
          setErrorMessage(err.message);
        } else {
          setErrorMessage('Não foi possível concluir o cadastro inicial.');
        }
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (!login.trim() || !password) {
      setErrorMessage('Informe seu login e sua senha.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await api.login({
        login: login.trim().toLowerCase(),
        password,
      });
      setPassword('');
      onAuthenticated(res.operator);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage('Erro ao realizar login. Tente novamente.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isBootstrapMode ? 'Configuração Inicial do Administrador' : 'Acesso ao PDV'}
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
        <div className="px-6 pt-6 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#10B981] text-white shrink-0">
              <i
                className={`fa-solid ${isBootstrapMode ? 'fa-shield-halved' : 'fa-cash-register'} text-base`}
                aria-hidden="true"
              />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#10B981]">
                {storeName || 'PDV Pessoal 2.0'}
              </p>
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 truncate">
                {isBootstrapMode ? 'Configurar Administrador Inicial' : 'Entrar no Sistema'}
              </h2>
            </div>
          </div>
          <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            {isBootstrapMode
              ? 'Primeiro acesso detectado. Defina o administrador principal e sua senha individual de acesso. Esta etapa é única.'
              : 'Informe seu login e senha de operador para iniciar uma sessão autenticada.'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {errorMessage && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300 flex items-start gap-2"
            >
              <i className="fa-solid fa-circle-exclamation mt-0.5 shrink-0" aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          )}

          {isBootstrapMode && (
            <div>
              <label
                htmlFor="auth-bootstrap-name"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Nome do Administrador *
              </label>
              <input
                id="auth-bootstrap-name"
                type="text"
                autoFocus
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex.: Maria Silva"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="auth-login"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Login de Acesso *
            </label>
            <input
              id="auth-login"
              type="text"
              autoFocus={!isBootstrapMode}
              autoComplete="username"
              required
              value={login}
              onChange={(e) => setLogin(e.target.value)}
              placeholder={isBootstrapMode ? 'Ex.: admin.loja' : 'Seu login'}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="auth-password"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Senha *
            </label>
            <div className="relative">
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={isBootstrapMode ? 'new-password' : 'current-password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isBootstrapMode ? 'Mínimo de 6 caracteres' : 'Sua senha'}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 pl-3 pr-10 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 cursor-pointer"
              >
                <i
                  className={`fa-solid ${showPassword ? 'fa-eye-slash' : 'fa-eye'} text-xs`}
                  aria-hidden="true"
                />
              </button>
            </div>
          </div>

          {isBootstrapMode && (
            <div>
              <label
                htmlFor="auth-bootstrap-confirm"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Confirmar Senha *
              </label>
              <input
                id="auth-bootstrap-confirm"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repita a senha"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full rounded-lg bg-[#10B981] hover:bg-emerald-600 disabled:opacity-55 px-4 py-2.5 text-sm font-semibold text-white transition-colors cursor-pointer inline-flex items-center justify-center gap-2"
          >
            <i
              className={`fa-solid ${
                isSubmitting
                  ? 'fa-spinner fa-spin'
                  : isBootstrapMode
                    ? 'fa-check'
                    : 'fa-right-to-bracket'
              } text-xs`}
              aria-hidden="true"
            />
            <span>
              {isSubmitting
                ? 'Processando...'
                : isBootstrapMode
                  ? 'Criar Administrador e Entrar'
                  : 'Entrar no Sistema'}
            </span>
          </button>
        </form>
      </div>
    </div>
  );
};

interface ChangePasswordModalProps {
  isOpen: boolean;
  operatorName: string;
  onClose: () => void;
  onSuccess: () => void;
}

export const ChangePasswordModal: React.FC<ChangePasswordModalProps> = ({
  isOpen,
  operatorName,
  onClose,
  onSuccess,
}) => {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    if (newPassword.length < 6) {
      setErrorMessage('A nova senha deve ter no mínimo 6 caracteres.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMessage('A confirmação da nova senha não confere.');
      return;
    }

    setIsSubmitting(true);
    try {
      await api.changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      onSuccess();
      onClose();
    } catch (err) {
      setErrorMessage(
        err instanceof ApiClientError ? err.message : 'Erro ao alterar senha.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[1px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Alterar senha do operador"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Alterar Minha Senha
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">{operatorName}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 cursor-pointer"
          >
            <i className="fa-solid fa-xmark" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
          {errorMessage && (
            <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-700 dark:text-red-300">
              {errorMessage}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Senha Atual *
            </label>
            <input
              type="password"
              required
              autoFocus
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Nova Senha *
            </label>
            <input
              type="password"
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Mínimo 6 caracteres"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Confirmar Nova Senha *
            </label>
            <input
              type="password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#10B981] hover:bg-emerald-600 disabled:opacity-50 text-white cursor-pointer"
            >
              {isSubmitting ? 'Salvando...' : 'Salvar Nova Senha'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
