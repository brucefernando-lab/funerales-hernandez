import React, { useState, useEffect } from 'react';
import { useAuth } from './context/AuthContext';
import { Header } from './components/Header';
import { BottomNav, NavTab } from './components/BottomNav';
import { TodayView } from './views/TodayView';
import { CotizadorView } from './views/CotizadorView';
import { TasksView } from './views/TasksView';
import { MetricsView } from './views/MetricsView';
import { ContactsView } from './views/ContactsView';
import { CursosView } from './views/CursosView';
import { AdminView } from './views/AdminView';
import { AdvisorLoginView } from './views/AdvisorLoginView';
import { ModalQuickCapture, InitialPackageData } from './components/ModalQuickCapture';
import { ToastContainer, ToastMessage } from './components/Toast';
import { storage, getTodayDateString } from './services/storage';
import { TaskPending, Activity, Sale, Contact, User } from './types';

export const App: React.FC = () => {
  const { currentUser, allUsers, switchDemoUser } = useAuth();

  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState<boolean>(() => {
    return sessionStorage.getItem('fh_admin_auth') === 'true';
  });

  // Advisor login state strictly based on active sessionStorage
  const [isAdvisorLoggedIn, setIsAdvisorLoggedIn] = useState<boolean>(() => {
    return Boolean(sessionStorage.getItem('fh_advisor_session'));
  });

  const [activeTab, setActiveTab] = useState<NavTab>('hoy');
  const [isQuickCaptureOpen, setIsQuickCaptureOpen] = useState(false);
  const [captureInitialContact, setCaptureInitialContact] = useState<{ id?: string; name: string; phone: string } | undefined>(undefined);
  const [captureInitialPackage, setCaptureInitialPackage] = useState<InitialPackageData | undefined>(undefined);
  const [completingTaskId, setCompletingTaskId] = useState<string | undefined>(undefined);

  // Live state from storage
  const [tasks, setTasks] = useState<TaskPending[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const loadData = () => {
    setTasks(storage.getTasks());
    setActivities(storage.getActivities());
    setSales(storage.getSales());
    setContacts(storage.getContacts());
  };

  useEffect(() => {
    storage.initialize();
    loadData();

    const handleStorageChange = () => {
      loadData();
    };

    window.addEventListener('fh_storage_change', handleStorageChange);
    return () => window.removeEventListener('fh_storage_change', handleStorageChange);
  }, []);

  // Sync current user with session storage for advisor or admin, and force logout if deactivated
  useEffect(() => {
    if (allUsers.length === 0) return;

    if (isAdminAuthenticated) {
      const adminSessionId = sessionStorage.getItem('fh_admin_session');
      if (adminSessionId) {
        const admin = allUsers.find(u => u.id === adminSessionId);
        if (!admin || !admin.active) {
          sessionStorage.removeItem('fh_admin_auth');
          sessionStorage.removeItem('fh_admin_session');
          setIsAdminAuthenticated(false);
          return;
        }
        if (currentUser.id !== adminSessionId) {
          switchDemoUser(adminSessionId);
        }
      }
      return;
    }

    const advisorSessionId = sessionStorage.getItem('fh_advisor_session');
    if (advisorSessionId) {
      const adv = allUsers.find(u => u.id === advisorSessionId);
      if (!adv || !adv.active) {
        sessionStorage.removeItem('fh_advisor_session');
        setIsAdvisorLoggedIn(false);
        return;
      }
      if (currentUser.id !== advisorSessionId) {
        switchDemoUser(advisorSessionId);
      }
    }
  }, [allUsers, currentUser.id, isAdminAuthenticated, switchDemoUser]);

  const showToast = (title: string, message?: string, type: 'success' | 'warning' | 'error' | 'info' = 'success') => {
    const newToast: ToastMessage = {
      id: `toast_${Date.now()}_${Math.random()}`,
      title,
      message,
      type
    };
    setToasts(prev => [...prev, newToast]);

    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== newToast.id));
    }, 4500);
  };

  const handleDismissToast = (id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  };

  const handleOpenQuickCapture = (
    contact?: { id?: string; name: string; phone: string },
    pkg?: InitialPackageData,
    taskId?: string
  ) => {
    setCaptureInitialContact(contact);
    setCaptureInitialPackage(pkg);
    setCompletingTaskId(taskId);
    setIsQuickCaptureOpen(true);
  };

  const handleCompleteTask = (task: TaskPending) => {
    handleOpenQuickCapture(
      {
        id: task.contactId,
        name: task.contactName,
        phone: task.contactPhone
      },
      undefined,
      task.id
    );
  };

  const handleRescheduleTask = (task: TaskPending, newDate: string, newTime: string) => {
    const updated = {
      ...task,
      dueDate: newDate,
      dueTime: newTime
    };
    storage.saveTask(updated);
    loadData();
    showToast('Pendiente reprogramado', `Nueva fecha: ${newDate} a las ${newTime}`, 'info');
  };

  const handleLogout = () => {
    setIsAdminAuthenticated(false);
    setIsAdvisorLoggedIn(false);
    sessionStorage.removeItem('fh_admin_auth');
    sessionStorage.removeItem('fh_admin_session');
    sessionStorage.removeItem('fh_advisor_session');
    const firstAdvisor = allUsers.find(u => u.role === 'asesor');
    if (firstAdvisor) switchDemoUser(firstAdvisor.id);
    window.history.pushState({}, '', '/');
  };

  const handleUnifiedLogin = (user: User) => {
    switchDemoUser(user.id);
    if (user.role === 'admin' || user.role === 'super_admin') {
      setIsAdminAuthenticated(true);
      setIsAdvisorLoggedIn(false);
      sessionStorage.setItem('fh_admin_auth', 'true');
      sessionStorage.setItem('fh_admin_session', user.id);
      sessionStorage.removeItem('fh_advisor_session');
    } else {
      setIsAdvisorLoggedIn(true);
      setIsAdminAuthenticated(false);
      sessionStorage.setItem('fh_advisor_session', user.id);
      sessionStorage.removeItem('fh_admin_auth');
      sessionStorage.removeItem('fh_admin_session');
    }
  };

  const todayStr = getTodayDateString();
  const pendingCount = tasks.filter(t => t.userId === currentUser?.id && !t.isCompleted && t.dueDate <= todayStr).length;

  // 1. UNIFIED LOGIN: Single entrypoint for everyone
  if (!isAdminAuthenticated && !isAdvisorLoggedIn) {
    return (
      <AdvisorLoginView
        onSuccess={handleUnifiedLogin}
      />
    );
  }

  // 2. EXECUTIVE PANEL: Owners & Leadership
  if (isAdminAuthenticated) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col font-sans selection:bg-amber-600 selection:text-white">
        <ToastContainer toasts={toasts} onDismiss={handleDismissToast} />
        
        <Header 
          onLogout={handleLogout}
          activeTab={activeTab === 'cotizador' ? 'cotizador' : activeTab === 'metricas' ? 'metricas' : activeTab === 'cursos' ? 'cursos' : 'admin'}
          onTabChange={(tab) => setActiveTab(tab)}
          isExecutivePortal={true}
          onOpenQuickCapture={() => handleOpenQuickCapture()}
        />

        <main className="flex-1 max-w-md md:max-w-6xl lg:max-w-7xl w-full mx-auto px-3.5 md:px-6 pt-3.5 md:pt-6 pb-24 md:pb-12">
          {activeTab === 'cotizador' ? (
            <CotizadorView
              onSelectPlanToRegister={(plan, chapelId, term) => {
                const chapelName = chapelId === 'constitucion' 
                  ? 'Capillas Constitución' 
                  : chapelId === 'dr_mier' 
                  ? 'Capillas Dr. Mier' 
                  : 'Plan Bienestar';

                handleOpenQuickCapture(
                  undefined,
                  {
                    id: plan.id,
                    name: `${plan.name} (${chapelName})`,
                    price: term ? term.total : plan.contado,
                    chapelId,
                    termSummary: term 
                      ? `${term.termMonths} Meses • Semanal: $${term.weekly.toLocaleString('es-MX')}` 
                      : 'Pago Único de Contado'
                  }
                );
              }}
            />
          ) : activeTab === 'metricas' ? (
            <MetricsView
              activities={activities}
              sales={sales}
              isExecutive={true}
            />
          ) : activeTab === 'cursos' ? (
            <CursosView
              isExecutive={true}
              onShowToast={showToast}
            />
          ) : (
            <AdminView
              activities={activities}
              sales={sales}
              onRefreshData={loadData}
              onShowToast={(msg) => showToast('Sistema Actualizado', msg, 'success')}
              onOpenNewContact={() => handleOpenQuickCapture()}
            />
          )}
        </main>

        {/* Mobile Navigation for Executive Portal */}
        <BottomNav
          activeTab={activeTab === 'cotizador' ? 'cotizador' : activeTab === 'metricas' ? 'metricas' : activeTab === 'cursos' ? 'cursos' : 'admin'}
          onTabChange={(tab) => setActiveTab(tab)}
          onOpenQuickCapture={() => handleOpenQuickCapture()}
          pendingTasksCount={0}
          isExecutivePortal={true}
        />

        {/* Speed Quick Capture Modal (<20 seconds) for Executive Portal */}
        <ModalQuickCapture
          isOpen={isQuickCaptureOpen}
          onClose={() => {
            setIsQuickCaptureOpen(false);
            setCaptureInitialPackage(undefined);
            setCaptureInitialContact(undefined);
            setCompletingTaskId(undefined);
          }}
          initialContact={captureInitialContact}
          initialPackage={captureInitialPackage}
          onSuccess={(msg) => {
            if (completingTaskId) {
              storage.completeTask(completingTaskId);
              setCompletingTaskId(undefined);
            }
            loadData();
            showToast('Prospecto Registrado', msg, 'success');
          }}
        />
      </div>
    );
  }

  // 3. SALES ADVISOR CRM: Individual salesperson pipeline
  return (
    <div className="min-h-screen bg-slate-950 flex flex-col font-sans selection:bg-amber-600 selection:text-white">
      {/* Toast notifications container */}
      <ToastContainer toasts={toasts} onDismiss={handleDismissToast} />

      {/* Top Header */}
      <Header 
        onLogout={handleLogout}
        activeTab={activeTab}
        onTabChange={(tab) => setActiveTab(tab)}
        onOpenQuickCapture={() => handleOpenQuickCapture()}
        pendingTasksCount={pendingCount}
        isExecutivePortal={false}
      />

      {/* Main View Area: Responsive for Mobile (Phone) & Desktop (Office PC) */}
      <main className="flex-1 max-w-md md:max-w-6xl lg:max-w-7xl w-full mx-auto px-3.5 md:px-6 pt-3.5 md:pt-6">
        {activeTab === 'hoy' && (
          <TodayView
            activities={activities}
            tasks={tasks}
            sales={sales}
            onOpenQuickCapture={() => handleOpenQuickCapture()}
            onCompleteTask={handleCompleteTask}
            onRescheduleTask={handleRescheduleTask}
            onNavigateToTasks={() => setActiveTab('pendientes')}
            onNavigateToCotizador={() => setActiveTab('cotizador')}
            onNavigateToContacts={() => setActiveTab('contactos')}
            onCorteSubmitted={() => {
              loadData();
              showToast('Corte Diario Asentado', 'Tu reporte de jornada oficial ha quedado registrado en la plataforma.', 'success');
            }}
          />
        )}

        {activeTab === 'cotizador' && (
          <CotizadorView
            onSelectPlanToRegister={(plan, chapelId, term) => {
              const chapelName = chapelId === 'constitucion' 
                ? 'Capillas Constitución' 
                : chapelId === 'dr_mier' 
                ? 'Capillas Dr. Mier' 
                : 'Plan Bienestar';

              handleOpenQuickCapture(
                undefined,
                {
                  id: plan.id,
                  name: `${plan.name} (${chapelName})`,
                  price: term ? term.total : plan.contado,
                  chapelId,
                  termSummary: term 
                    ? `${term.termMonths} Meses • Semanal: $${term.weekly.toLocaleString('es-MX')}` 
                    : 'Pago Único de Contado'
                }
              );
            }}
          />
        )}

        {activeTab === 'pendientes' && (
          <TasksView
            tasks={tasks}
            onCompleteTask={handleCompleteTask}
            onRescheduleTask={handleRescheduleTask}
            onOpenQuickCapture={() => handleOpenQuickCapture()}
          />
        )}

        {activeTab === 'metricas' && (
          <MetricsView
            activities={activities}
            sales={sales}
          />
        )}

        {activeTab === 'contactos' && (
          <ContactsView
            contacts={contacts}
            onOpenQuickCaptureWithContact={(c) => handleOpenQuickCapture(c)}
            onOpenNewCapture={() => handleOpenQuickCapture()}
          />
        )}

        {activeTab === 'cursos' && (
          <CursosView
            isExecutive={false}
            onShowToast={showToast}
          />
        )}
      </main>

      {/* Ergonomic Bottom Navigation Bar (Mobile only, strictly advisor options) */}
      <BottomNav
        activeTab={activeTab}
        onTabChange={(tab) => setActiveTab(tab)}
        onOpenQuickCapture={() => handleOpenQuickCapture()}
        pendingTasksCount={pendingCount}
      />

      {/* Speed Quick Capture Modal (<20 seconds) */}
      <ModalQuickCapture
        isOpen={isQuickCaptureOpen}
        onClose={() => {
          setIsQuickCaptureOpen(false);
          setCaptureInitialPackage(undefined);
          setCaptureInitialContact(undefined);
          setCompletingTaskId(undefined);
        }}
        initialContact={captureInitialContact}
        initialPackage={captureInitialPackage}
        onSuccess={(msg) => {
          if (completingTaskId) {
            storage.completeTask(completingTaskId);
            setCompletingTaskId(undefined);
          }
          loadData();
          showToast('Registro Exitoso', msg, 'success');
        }}
      />
    </div>
  );
};
