import { appendEmailOpenPixel } from '@/lib/email-open-tracking';
import { isAuthorizedCron } from '@/lib/cron-auth';
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { generateDailyMessage } from '@/lib/gemini';
import { requireAuth } from '@/lib/auth-server';
import nodemailer from 'nodemailer';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

async function handleDailyMessageDispatch(request: Request) {
  try {
    const isCronAuthorized = isAuthorizedCron(request);

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !supabaseServiceRoleKey) {
      return NextResponse.json({ error: 'Supabase não configurado' }, { status: 500 });
    }

    const supabase = createClient(supabaseUrl, supabaseServiceRoleKey);

    if (!isCronAuthorized) {
      let user;
      try {
        user = await requireAuth(request);
      } catch {
        return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
      }

      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .maybeSingle();
      if (profileError) {
        console.error('[CRON] Não foi possível validar o papel do usuário:', profileError.message);
        return NextResponse.json({ error: 'Não foi possível validar as permissões' }, { status: 503 });
      }
      if (!profile || !['admin', 'superadmin'].includes(profile.role)) {
        return NextResponse.json({ error: 'Acesso restrito à administração' }, { status: 403 });
      }
    }

    // 1. Gerar devocional via IA
    console.log('[CRON] Iniciando geração da mensagem do dia...');
    const generatedContent = await generateDailyMessage();
    
    // 2. Atualizar o template no banco
    console.log('[CRON] Atualizando banco de dados...');
    const { error: updateError } = await supabase
      .from('email_templates')
      .update({
        subject: generatedContent.subject,
        html_content: generatedContent.html
      })
      .eq('key', 'mensagem_do_dia');

    if (updateError) {
      console.error('[CRON] Erro ao atualizar template:', updateError);
      return NextResponse.json({ error: 'Erro ao salvar template' }, { status: 500 });
    }

    // 3. Buscar todos os usuários para envio
    console.log('[CRON] Buscando usuários pendentes...');
    const { data: profiles, error: pError } = await supabase
      .from('profiles')
      .select('id, full_name, username, email')
      .not('email', 'is', null);

    if (pError || !profiles) {
      return NextResponse.json({ error: 'Erro ao buscar usuários' }, { status: 500 });
    }

    // 🔒 Proteção Anti-Spam / Anti-Duplicidade: Evita enviar mais de uma vez no mesmo dia para o mesmo usuário
    const todayStart = new Date();
    todayStart.setUTCHours(0, 0, 0, 0);
    const { data: alreadySentToday, error: historyError } = await supabase
      .from('email_logs')
      .select('email, user_id')
      .eq('template_key', 'mensagem_do_dia')
      .eq('status', 'success')
      .gte('sent_at', todayStart.toISOString());

    if (historyError) {
      return NextResponse.json({ error: 'Histórico de envios indisponível' }, { status: 503 });
    }

    const alreadySentSet = new Set(
      (alreadySentToday || []).map(l => l.email?.toLowerCase()).filter(Boolean)
    );

    const pendingProfiles = profiles.filter(p => {
      const email = p.email?.trim().toLowerCase();
      return email && !alreadySentSet.has(email);
    });

    if (pendingProfiles.length === 0) {
      console.log('[CRON] Todos os usuários já receberam a mensagem de hoje.');
      return NextResponse.json({
        success: true,
        message: 'Devocional de hoje já foi entregue a todos os membros.',
        total_profiles: profiles.length,
        already_sent: alreadySentSet.size,
        sent_now: 0
      }, { status: 200 });
    }

    // 4. Configuração do Mailer
    const smtpEmail = process.env.SMTP_EMAIL;
    const smtpPassword = process.env.SMTP_PASSWORD;
    const smtpHost = process.env.SMTP_HOST || 'smtp.gmail.com';
    const smtpPort = Number(process.env.SMTP_PORT) || 465;

    const resendApiKey = process.env.RESEND_API_KEY;
    const senderEmail = process.env.RESEND_SENDER_EMAIL || 'FéConecta <contato@feconecta.shop>';

    if (!smtpEmail && !resendApiKey) {
      return NextResponse.json({ error: 'Nenhum provedor de e-mail configurado' }, { status: 500 });
    }

    let transporter: nodemailer.Transporter | null = null;
    if (smtpEmail && smtpPassword) {
      transporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465,
        auth: {
          user: smtpEmail,
          pass: smtpPassword,
        }
      });
    }


    let successCount = 0;
    let errorCount = 0;

    console.log(`[CRON] Iniciando envio em lote para ${pendingProfiles.length} usuários.`);

    // 5. Disparo em lote com controle de Rate Limit (Evita erro 429 do Resend e protege reputação do domínio)
    const BATCH_SIZE = 5;
    
    for (let i = 0; i < pendingProfiles.length; i += BATCH_SIZE) {
      const batch = pendingProfiles.slice(i, i + BATCH_SIZE);
      
      const sendPromises = batch.map(async (user) => {
        const email = user.email.trim();
        const name = user.full_name || user.username || 'Membro';
        const userId = user.id;

        try {
          let finalHtml = generatedContent.html.replace(/{{name}}/g, name);

          const { data: insertedLog } = await supabase.from('email_logs').insert({
            user_id: userId,
            email: email,
            template_key: 'mensagem_do_dia',
            subject: generatedContent.subject,
            open_tracking_enabled: true,
            status: 'sending'
          }).select('id').single();

          const logId = insertedLog?.id;

          if (logId) {
            finalHtml = appendEmailOpenPixel(finalHtml, logId);
          }

          let sentSuccess = false;
          let errorMessage: string | null = null;

          // 1. Tenta envio prioritário via Resend API com cabeçalhos anti-spam
          if (resendApiKey) {
            try {
              const resendRes = await fetch('https://api.resend.com/emails', {
                method: 'POST',
                headers: {
                  'Authorization': `Bearer ${resendApiKey}`,
                  'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                  from: senderEmail,
                  to: [email],
                  subject: generatedContent.subject,
                  html: finalHtml,
                  headers: {
                    'List-Unsubscribe': '<mailto:contato@feconecta.shop?subject=unsubscribe>',
                    'Precedence': 'bulk',
                    'X-Auto-Response-Suppress': 'OOF, AutoReply'
                  }
                }),
              });

              if (resendRes.ok) {
                sentSuccess = true;
              } else {
                const d = await resendRes.json().catch(() => ({}));
                errorMessage = d.message || `Erro Resend HTTP ${resendRes.status}`;
                console.warn(`[CRON] Resend falhou para ${email} (${errorMessage}). Tentando fallback SMTP...`);
              }
            } catch (e: any) {
              errorMessage = e.message;
              console.warn(`[CRON] Exceção Resend para ${email}. Tentando fallback SMTP...`);
            }
          }

          // 2. Fallback para SMTP caso Resend não esteja configurado ou tenha falhado
          if (!sentSuccess && transporter && smtpEmail) {
            try {
              await transporter.sendMail({
                from: `"FéConecta" <${smtpEmail}>`,
                to: email,
                replyTo: smtpEmail,
                subject: generatedContent.subject,
                text: finalHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
                html: finalHtml,
                headers: {
                  'List-Unsubscribe': `<mailto:${smtpEmail}?subject=unsubscribe>`,
                  'Precedence': 'bulk'
                }
              });
              sentSuccess = true;
              errorMessage = null; // Limpa erro pois fallback teve sucesso
            } catch (e: any) {
              errorMessage = e.message;
              console.error(`[CRON] Falha também no SMTP para ${email}:`, e);
            }
          }

          const result = { status: sentSuccess ? 'success' : 'error', error_message: errorMessage };
          const { error: logError } = logId
            ? await supabase.from('email_logs').update(result).eq('id', logId)
            : await supabase.from('email_logs').insert({
                ...result,
                user_id: userId,
                email,
                template_key: 'mensagem_do_dia',
                subject: generatedContent.subject,
              });
          if (logError) console.error('[CRON] Falha ao registrar resultado do envio:', logError.code);

          if (sentSuccess) successCount++;
          else errorCount++;

        } catch (err) {
          console.error(`[CRON] Erro no envio de e-mail para usuário ID ${userId}:`, err);
          errorCount++;
        }
      });

      await Promise.all(sendPromises);
      
      // Pequeno delay entre os lotes para não estourar limite do Resend
      if (i + BATCH_SIZE < profiles.length) {
        await new Promise(resolve => setTimeout(resolve, 500));
      }
    }

    console.log(`[CRON] Finalizado. Sucessos: ${successCount}, Erros: ${errorCount}`);
    return NextResponse.json({ success: errorCount === 0, sent: successCount, failed: errorCount }, { status: errorCount ? 502 : 200 });

  } catch (error: any) {
    console.error('[CRON] Erro crítico:', error);
    return NextResponse.json({ error: error.message || 'Erro interno' }, { status: 500 });
  }
}

export async function GET(request: Request) {
  return handleDailyMessageDispatch(request);
}

export async function POST(request: Request) {
  return handleDailyMessageDispatch(request);
}
