"use client";

import React, { useState, useEffect } from "react";
import {
  Flame,
  Calendar,
  Church,
  ShieldCheck,
  Users,
  Globe,
  Smartphone,
  CheckCircle2,
  XCircle,
  Loader2,
  AtSign,
  Mail
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { signOutCurrentInstallation } from "@/lib/push-installation";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import Link from "next/link";
import { z } from "zod";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { setStoredProfile } from "@/lib/profile-cache";
import { isAwaitingGuardian, isGoogleRegistrationComplete, readRegistrationProfile, usesGoogleAccount, type RegistrationProfile } from "@/lib/google-registration";
import { checkAgeCompliance, getMaxBirthdate } from "@/lib/age-compliance";

export default function CompleteProfilePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [isFetching, setIsFetching] = useState(true);
  const [currentUser, setCurrentUser] = useState<RegistrationProfile | null>(null);
  const [googleAccount, setGoogleAccount] = useState(false);
  const [storageReady, setStorageReady] = useState(true);
  const [fetchError, setFetchError] = useState(false);
  const [fetchAttempt, setFetchAttempt] = useState(0);

  // LGPD Art. 14 — consentimento parental para adolescentes (13–17)
  const [guardianEmail, setGuardianEmail] = useState("");
  const [guardianEmailError, setGuardianEmailError] = useState("");

  const [formData, setFormData] = useState({
    username: "",
    birthdate: "",
    gender: "",
    phone: "",
    church: "",
    country: "Brasil",
    state: "",
    city: "",
    accepted_terms: false,
  });

  const ageCompliance = checkAgeCompliance(formData.birthdate);
  const [usernameStatus, setUsernameStatus] = useState<'idle' | 'checking' | 'available' | 'taken'>('idle');
  const [errors, setErrors] = useState<Record<string, string>>({});


  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const fetchProfile = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!active) return;
        if (!session) {
          router.replace("/login");
          return;
        }
        const google = usesGoogleAccount(session.user);
        const { profile, details, storageReady } = await readRegistrationProfile(supabase, session.user.id, google, controller.signal);
        if (!active) return;
        if (!profile && !google) throw new Error("Perfil indisponível");
        const saved = { ...(profile ?? { id: session.user.id }), ...details };

        setGoogleAccount(google);
        setStorageReady(storageReady);
        setCurrentUser(saved);
        const awaitingGuardian = google && isAwaitingGuardian(saved);
        const completed = google
          ? isGoogleRegistrationComplete(saved) && (!awaitingGuardian || Boolean(details))
          : saved.username || (saved.full_name && saved.accepted_terms);
        if (completed) {
          router.replace(awaitingGuardian ? "/guardian/pending" : "/");
          return;
        }

        setGuardianEmail(saved.guardian_email ?? "");
        setFormData({
          username: saved.username ?? "",
          birthdate: saved.birthdate ?? "",
          gender: saved.gender ?? "",
          phone: saved.phone ?? "",
          church: saved.church ?? "",
          country: saved.country || "Brasil",
          state: saved.state ?? "",
          city: saved.city ?? "",
          accepted_terms: saved.accepted_terms ?? false,
        });
      } catch (err) {
        if (!active) return;
        console.error("Erro ao buscar perfil:", err);
        setFetchError(true);
      } finally {
        if (active) setIsFetching(false);
      }
    };
    void fetchProfile();
    return () => {
      active = false;
      controller.abort();
    };
  }, [router, fetchAttempt]);

  const updateField = (key: string, value: any) => {
    setFormData((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) {
      setErrors((prev) => {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
    }
  };

  useEffect(() => {
    const checkUsername = async () => {
      const username = formData.username.trim();
      if (username === currentUser?.username) {
         setUsernameStatus('idle');
         return;
      }
      if (username.length < 3) {
        setUsernameStatus('idle');
        return;
      }

      setUsernameStatus('checking');

      const { data, error } = await supabase
        .from('profiles')
        .select('username')
        .eq('username', username.toLowerCase())
        .maybeSingle();

      if (error) {
        console.error('Erro ao checar username:', error);
        setUsernameStatus('idle');
      } else if (data) {
        setUsernameStatus('taken');
      } else {
        setUsernameStatus('available');
      }
    };

    const timer = setTimeout(checkUsername, 500);
    return () => clearTimeout(timer);
  }, [formData.username, currentUser?.username]);

  const validate = () => {
    const errs: Record<string, string> = {};
    if (!formData.accepted_terms) errs.accepted_terms = "Você precisa aceitar os Termos de Uso";
    if (!formData.username.trim()) errs.username = "Nome de usuário é obrigatório";
    else if (usernameStatus === 'taken') errs.username = "Este nome de usuário já está em uso";
    else if (usernameStatus === 'checking') errs.username = "Verificando disponibilidade...";
    if (!formData.birthdate || ageCompliance.age < 0) {
      errs.birthdate = "Data de nascimento é obrigatória";
    } else {
      // LGPD Art. 14 — proteção de crianças e adolescentes
      if (ageCompliance.isBlocked) {
        errs.birthdate = "O FéConecta não permite o cadastro de crianças menores de 13 anos (LGPD Art. 14).";
      } else if (ageCompliance.requiresConsent) {
        if (!guardianEmail.trim()) {
          setGuardianEmailError("O e-mail do responsável legal é obrigatório para menores de 18 anos.");
          errs.birthdate = " ";
        } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guardianEmail)) {
          setGuardianEmailError("E-mail do responsável inválido.");
          errs.birthdate = " ";
        } else {
          setGuardianEmailError("");
        }
      }
    }
    if (!formData.gender) errs.gender = "Selecione o gênero";
    if (!formData.country.trim()) errs.country = "País é obrigatório";
    if (!formData.state.trim()) errs.state = "Estado é obrigatório";
    if (!formData.city.trim()) errs.city = "Cidade é obrigatória";
    if (!formData.phone.trim()) errs.phone = "Telefone é obrigatório";
    else if (!/^[+\d() -]+$/.test(formData.phone) || !/^\d{10,15}$/.test(formData.phone.replace(/\D/g, ""))) {
      errs.phone = "Informe um telefone válido com DDD";
    }
    
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async () => {
    if (!currentUser || !storageReady) return;
    if (!validate()) {
      toast.error("Preencha todos os campos corretamente.");
      return;
    }

    setLoading(true);
    
    try {
      const ProfileSchema = z.object({
        username: z.string().min(3).max(30).regex(/^[a-zA-Z0-9_]+$/),
        gender: z.string().max(20),
        country: z.string().max(50),
        state: z.string().max(50),
        city: z.string().max(100),
        church: z.string().max(100),
        phone: z.string().max(20)
      });

      const updateData = {
        username: formData.username.toLowerCase().trim(),
        birthdate: formData.birthdate,
        gender: formData.gender,
        country: formData.country.trim(),
        state: formData.state.trim(),
        city: formData.city.trim(),
        phone: formData.phone.trim(),
        church: formData.church.trim(),
        accepted_terms: true,
        accepted_terms_at: currentUser?.accepted_terms_at || new Date().toISOString(),
        updated_at: new Date().toISOString(),
        // LGPD Art. 14 — Conformidade com proteção de menores
        is_minor: ageCompliance.requiresConsent,
        guardian_email: ageCompliance.requiresConsent ? guardianEmail.toLowerCase().trim() : null,
      };


      ProfileSchema.parse({
         username: updateData.username,
         gender: updateData.gender,
         country: updateData.country,
         state: updateData.state,
         city: updateData.city,
         church: updateData.church,
         phone: updateData.phone
      });

      if (googleAccount) {
        const { error } = await supabase.rpc("save_google_registration", { registration: updateData });
        if (error) throw error;

        const alreadyApproved = currentUser.guardian_approved === true
          && currentUser.guardian_email?.toLowerCase() === updateData.guardian_email;
        if (updateData.is_minor && !alreadyApproved) {
          const { data: { session } } = await supabase.auth.getSession();
          if (session) {
            try {
              const response = await fetch("/api/guardian/send-consent", {
                method: "POST",
                headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
                body: JSON.stringify({ profile_registration: true }),
              });
              if (!response.ok) throw new Error("Envio indisponível");
            } catch {
              toast.error("Use a opção de reenvio na tela de autorização.");
            }
          }
          window.location.replace("/guardian/pending");
          return;
        }

        window.location.replace("/");
        return;
      }

      const { error } = await supabase
        .from("profiles")
        .update(updateData)
        .eq('id', currentUser.id);

      if (error) throw error;

      const firstName = updateData.username.split('_')[0] || currentUser.first_name || 'Usuário';
      fetch('/api/emails/welcome', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          email: currentUser.email, 
          name: firstName, 
          user_id: currentUser.id,
        })
      }).catch(err => console.error("Erro ao disparar welcome email:", err));

      if ('Notification' in window && Notification.permission === 'default') {
        await Notification.requestPermission();
      }

      const updatedProfile = { ...currentUser, ...updateData };
      setStoredProfile(updatedProfile);

      toast.success("Perfil atualizado com sucesso!");
      router.replace("/");
    } catch (err: any) {
      console.error("❌ Erro de Validação/Atualização:", err);
      if (err instanceof z.ZodError) {
        toast.error(err.issues[0]?.message || "Revise os dados do cadastro.");
      } else if (err.code === "23505") {
        setErrors(previous => ({ ...previous, username: "Este nome de usuário já está em uso" }));
        toast.error("Escolha outro nome de usuário.");
      } else {
        toast.error(err.message || "Erro ao atualizar perfil.");
      }
    } finally {
      setLoading(false);
    }
  };

  if (isFetching) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center bg-background">
         <Loader2 className="w-8 h-8 text-whatsapp-teal animate-spin" />
      </div>
    );
  }

  if (fetchError || !currentUser) {
    return (
      <div className="min-h-screen grid place-content-center gap-4 p-6 text-center">
        <p role="alert">Não foi possível carregar seu cadastro.</p>
        <Button onClick={() => {
          setFetchError(false);
          setIsFetching(true);
          setFetchAttempt(attempt => attempt + 1);
        }}>Tentar novamente</Button>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] flex flex-col items-center justify-start sm:justify-center bg-background w-full relative px-4 pt-12 pb-32">
      <div className="relative w-full max-w-md mx-auto flex flex-col shrink-0">
        
        <div className="flex flex-col items-center mb-8">
          <div className="w-16 h-16 rounded-[24px] bg-gradient-to-br from-whatsapp-teal to-whatsapp-green flex items-center justify-center mb-4 shadow-xl shadow-whatsapp-teal/20">
            <Flame className="w-8 h-8 text-white fill-white" />
          </div>
          <h1 className="text-3xl font-black text-foreground tracking-tight">Completar Perfil</h1>
          <p className="text-muted-foreground text-sm mt-2 text-center">Confira os dados já preenchidos e complete seu cadastro para acessar o FéConecta.</p>
        </div>

        <div className="bg-card border border-border/50 rounded-[24px] p-6 sm:p-8 shadow-sm space-y-6">
            <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-2">
                Informações Pendentes
            </h3>

            {/* Username */}
            <div className="space-y-2">
              <label className="text-xs font-semibold text-foreground ml-1">Nome de Usuário</label>
              <div className="relative">
                  <AtSign className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground z-10" />
                  <Input
                    type="text"
                    value={formData.username}
                    onChange={(e) =>
                        updateField("username", e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""))
                    }
                    className={cn(
                        "pl-10 pr-10",
                        errors.username && "border-red-500 focus-visible:ring-red-500",
                        usernameStatus === "available" && "border-green-500 focus-visible:ring-green-500"
                    )}
                    placeholder="nome_usuario"
                  />
                  <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center bg-transparent z-20 pointer-events-none">
                  {usernameStatus === "checking" && (
                      <Loader2 className="w-4 h-4 text-whatsapp-teal animate-spin" />
                  )}
                  {usernameStatus === "available" && formData.username.length >= 3 && (
                      <CheckCircle2 className="w-4 h-4 text-green-500 animate-in zoom-in duration-300" />
                  )}
                  {usernameStatus === "taken" && (
                      <XCircle className="w-4 h-4 text-red-500 animate-in zoom-in duration-300" />
                  )}
                  </div>
              </div>
              {errors.username && <p className="text-red-500 text-[11px] ml-1">{errors.username}</p>}
            </div>

            {/* Data de Nascimento — Conformidade LGPD Art. 14 */}
            <div className="space-y-2">
              <label htmlFor="registration-birthdate" className="text-xs font-semibold text-foreground ml-1">Data de Nascimento</label>
              <div className="relative">
                  <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground z-10" />
                  <Input
                    id="registration-birthdate"
                    type="date"
                    value={formData.birthdate}
                    max={getMaxBirthdate()}
                    onChange={(e) => updateField("birthdate", e.target.value)}
                    className={cn("pl-10", errors.birthdate && "border-red-500 focus-visible:ring-red-500")}
                  />
              </div>
              {/* Alerta: criança bloqueada (< 13 anos) */}
              {ageCompliance.isBlocked && (
                <div className="mt-1 p-3 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2">
                  <span className="text-base leading-none">🚫</span>
                  <div>
                    <p className="text-red-600 text-xs font-bold">Cadastro não permitido</p>
                    <p className="text-red-500 text-[11px] mt-0.5 leading-relaxed">
                      O FéConecta não permite o cadastro de crianças menores de 13 anos,
                      conforme o Art. 14 da LGPD e as normas da ANPD.
                    </p>
                  </div>
                </div>
              )}
              {errors.birthdate && errors.birthdate.trim() && !ageCompliance.isBlocked && (
                <p className="text-red-500 text-[11px] ml-1">{errors.birthdate}</p>
              )}
            </div>

            {/* Consentimento Parental — Adolescentes 13–17 anos (LGPD Art. 14) */}
            {ageCompliance.requiresConsent && !ageCompliance.isBlocked && (
              <div className="space-y-2 p-4 rounded-2xl bg-amber-50 border border-amber-200">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-amber-500" />
                  <span className="text-amber-700 text-xs font-black uppercase tracking-wider">
                    Autorização do Responsável Legal
                  </span>
                </div>
                <p className="text-amber-700/80 text-[11px] leading-relaxed">
                  Por ter entre 13 e 17 anos, a LGPD (Art. 14) exige o consentimento expresso
                  de um responsável legal. Informe o e-mail de um dos seus pais ou responsável —
                  enviaremos uma solicitação de autorização.
                </p>
                <div className="relative mt-1">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-amber-500 z-10" />
                  <Input
                    type="email"
                    value={guardianEmail}
                    onChange={(e) => {
                      setGuardianEmail(e.target.value);
                      setGuardianEmailError("");
                    }}
                    className="pl-10 border-amber-300 focus-visible:ring-amber-400"
                    placeholder="email.do.responsavel@exemplo.com"
                  />
                </div>
                {guardianEmailError && (
                  <p className="text-red-500 text-[11px] ml-1">{guardianEmailError}</p>
                )}
              </div>
            )}

            {/* Telefone */}
            <div className="space-y-2">
              <label className="text-xs font-semibold text-foreground ml-1">Telefone / WhatsApp</label>
              <div className="relative">
                  <Smartphone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground z-10" />
                  <Input
                    type="tel"
                    value={formData.phone}
                    onChange={(e) => updateField("phone", e.target.value)}
                    maxLength={20}
                    className={cn("pl-10", errors.phone && "border-red-500 focus-visible:ring-red-500")}
                    placeholder="(11) 99999-9999"
                  />
              </div>
              {errors.phone && <p className="text-red-500 text-[11px] ml-1">{errors.phone}</p>}
            </div>

            {/* Gênero */}
            <div className="space-y-2">
              <label htmlFor="registration-gender" className="text-xs font-semibold text-foreground ml-1">Gênero</label>
              <div className="relative flex h-10 w-full rounded-xl border border-gray-100 bg-gray-50 px-3 py-2 text-sm ring-offset-background focus-within:ring-2 focus-within:ring-whatsapp-green/20 dark:border-white/10 dark:bg-whatsapp-dark dark:text-white">
                  <Users className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
                  <select id="registration-gender"
                    value={formData.gender}
                    onChange={(e) => updateField("gender", e.target.value)}
                    className="w-full bg-transparent pl-8 outline-none appearance-none"
                  >
                    <option value="" className="bg-white text-gray-900 dark:bg-[#0a0a0a] dark:text-white">Selecione...</option>
                    <option value="masculino" className="bg-white text-gray-900 dark:bg-[#0a0a0a] dark:text-white">Masculino</option>
                    <option value="feminino" className="bg-white text-gray-900 dark:bg-[#0a0a0a] dark:text-white">Feminino</option>
                  </select>
              </div>
              {errors.gender && <p className="text-red-500 text-[11px] ml-1">{errors.gender}</p>}
            </div>

            <div className="pt-2">
              <h4 className="text-[10px] font-bold uppercase tracking-[0.2em] text-whatsapp-teal mb-4">Localização</h4>
              <div className="grid grid-cols-1 gap-4">
                  {/* País */}
                  <div className="space-y-2">
                    <label className="text-xs font-semibold text-foreground ml-1">País</label>
                    <div className="relative">
                        <Globe className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground z-10" />
                        <Input
                          type="text"
                          value={formData.country}
                          onChange={(e) => updateField("country", e.target.value)}
                          className={cn("pl-10", errors.country && "border-red-500")}
                          placeholder="Ex: Brasil"
                        />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    {/* Estado */}
                    <div className="space-y-2">
                        <label className="text-xs font-semibold text-foreground ml-1">Estado</label>
                        <Input
                            type="text"
                            value={formData.state}
                            onChange={(e) => updateField("state", e.target.value)}
                            className={cn(errors.state && "border-red-500")}
                            placeholder="Ex: SP"
                        />
                        {errors.state && <p className="text-red-500 text-[11px] ml-1">{errors.state}</p>}
                    </div>

                    {/* Cidade */}
                    <div className="space-y-2">
                        <label className="text-xs font-semibold text-foreground ml-1">Cidade</label>
                        <Input
                            type="text"
                            value={formData.city}
                            onChange={(e) => updateField("city", e.target.value)}
                            className={cn(errors.city && "border-red-500")}
                            placeholder="Sua cidade"
                        />
                        {errors.city && <p className="text-red-500 text-[11px] ml-1">{errors.city}</p>}
                    </div>
                  </div>
              </div>
            </div>

            <div className="space-y-2">
              <label htmlFor="registration-church" className="text-xs font-semibold text-foreground ml-1">Igreja que frequenta (opcional)</label>
              <div className="relative">
                <Church className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input id="registration-church" className="pl-10" value={formData.church} maxLength={100}
                  onChange={(event) => updateField("church", event.target.value)}
                  placeholder="Nome da igreja" />
              </div>
              <p className="text-xs text-muted-foreground">Deixe em branco se não frequenta ou prefere não informar.</p>
            </div>

            {/* Termos de Uso */}
            <div className="pt-4 pb-2">
              <label className="flex items-start gap-3 cursor-pointer group">
                  <div className="mt-0.5 flex-shrink-0">
                    <input
                        type="checkbox"
                        checked={formData.accepted_terms}
                        onChange={(e) => updateField("accepted_terms", e.target.checked)}
                        className="sr-only peer"
                    />
                    <div className="w-5 h-5 rounded-md border-2 border-muted-foreground/30 peer-checked:bg-whatsapp-green peer-checked:border-whatsapp-green flex items-center justify-center transition-all group-hover:border-whatsapp-green/50">
                        {formData.accepted_terms && <ShieldCheck className="w-3.5 h-3.5 text-white" />}
                    </div>
                  </div>
                  <span className="text-sm text-muted-foreground leading-relaxed">
                  Li e aceito os{" "}
                  <Link href="/terms" target="_blank" className="text-whatsapp-teal font-semibold hover:underline">
                      Termos de Uso
                  </Link>{" "}
                  e a{" "}
                  <Link href="/privacy" target="_blank" className="text-whatsapp-teal font-semibold hover:underline">
                      Política de Privacidade
                  </Link>
                  </span>
              </label>
              {errors.accepted_terms && <p className="text-red-500 text-[11px] ml-1 mt-1">{errors.accepted_terms}</p>}
            </div>
            
            {!storageReady && (
              <p role="alert" className="text-sm text-muted-foreground">
                O armazenamento privado do cadastro ainda não está disponível neste ambiente.
              </p>
            )}
            <Button
                type="button"
                onClick={handleSubmit}
                disabled={loading || !storageReady || !formData.accepted_terms}
                className="w-full h-12 bg-gradient-to-r from-whatsapp-green to-whatsapp-tealLight hover:from-whatsapp-teal hover:to-whatsapp-teal text-white font-bold rounded-xl"
            >
                {loading ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                <>
                    <ShieldCheck className="w-5 h-5 mr-2" /> Concluir Cadastro
                </>
                )}
            </Button>
            <Button type="button" variant="ghost" className="w-full" onClick={async () => {
              const result = await signOutCurrentInstallation();
              if (result?.error) toast.error("Não foi possível sair da conta.");
            }}>Sair da conta</Button>
        </div>
      </div>
    </div>
  );
}
