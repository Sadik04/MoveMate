import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getChatQuestions, sendChat } from '../api';
import { colors } from '../theme';

// MoveMate Assistant in the app (release 1.4): same answers as the website chat
// (built-in quick answers, or Google Gemini when GEMINI_API_KEY is set on the server).
// onAction(name) runs a button under an answer: 'estimate', 'register', 'track' or 'bookings'.

const ACTION_LABEL = {
  estimate: 'Get an instant estimate',
  register: 'Create an account',
  track: 'Track my move',
  bookings: 'My bookings',
};

const WELCOME = "Hi! I'm the MoveMate Assistant. Ask me about prices, areas, payments or how moving with MoveMate works.";

export default function ChatAssistant({ onAction, actions = [] }) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([{ from: 'bot', text: WELCOME }]);
  const [quick, setQuick] = useState([]);
  const [mode, setMode] = useState('faq');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const listRef = useRef(null);

  useEffect(() => {
    if (!open || quick.length) return;
    getChatQuestions()
      .then((r) => { setQuick(r.questions); setMode(r.mode); })
      .catch(() => {});
  }, [open, quick.length]);

  useEffect(() => {
    const t = setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 50);
    return () => clearTimeout(t);
  }, [messages, busy]);

  async function ask({ questionId, message, label }) {
    if (busy) return;
    const history = messages.slice(1).slice(-8).map(({ from, text: t }) => ({ from, text: t }));
    setMessages((m) => [...m, { from: 'user', text: label || message }]);
    setBusy(true);
    try {
      const r = await sendChat({ questionId, message, history });
      setMessages((m) => [...m, { from: 'bot', text: r.answer, action: r.action, suggestions: r.suggestions }]);
    } catch (err) {
      const msg = err.status === 429
        ? 'You are sending messages quickly. Please wait a minute.'
        : `Sorry, I couldn't answer just now. ${err.message}`;
      setMessages((m) => [...m, { from: 'bot', text: msg }]);
    } finally {
      setBusy(false);
    }
  }

  function submit() {
    const message = text.trim();
    if (!message || busy) return;
    setText('');
    ask({ message });
  }

  const last = messages[messages.length - 1];
  const chips = messages.length === 1 ? quick : (last.from === 'bot' && last.suggestions) || [];

  return (
    <>
      <Pressable
        style={({ pressed }) => [styles.fab, pressed && { opacity: 0.9 }]}
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel="Ask MoveMate"
      >
        <Text style={styles.fabText}>💬  Ask MoveMate</Text>
      </Pressable>

      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <SafeAreaView style={styles.sheet} edges={['top', 'bottom']}>
          <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <View style={styles.head}>
              <View style={styles.flex}>
                <Text style={styles.headTitle}>MoveMate Assistant</Text>
                <Text style={styles.headSub}>{mode === 'ai' ? 'AI answers · may make mistakes' : 'Quick answers'}</Text>
              </View>
              <Pressable onPress={() => setOpen(false)} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close chat">
                <Text style={styles.close}>×</Text>
              </Pressable>
            </View>

            <ScrollView ref={listRef} style={styles.list} contentContainerStyle={styles.listContent} keyboardShouldPersistTaps="handled">
              {messages.map((m, i) => (
                <View key={i} style={[styles.msg, m.from === 'user' ? styles.msgUser : styles.msgBot]}>
                  <Text style={m.from === 'user' ? styles.msgUserText : styles.msgBotText}>{m.text}</Text>
                  {m.from === 'bot' && m.action && actions.includes(m.action) ? (
                    <Pressable onPress={() => { setOpen(false); onAction(m.action); }} accessibilityRole="button">
                      <Text style={styles.action}>{ACTION_LABEL[m.action]} →</Text>
                    </Pressable>
                  ) : null}
                </View>
              ))}
              {busy ? (
                <View style={[styles.msg, styles.msgBot]} accessibilityLabel="Assistant is typing">
                  <ActivityIndicator color={colors.muted} />
                </View>
              ) : null}
            </ScrollView>

            {chips.length > 0 && !busy ? (
              <ScrollView horizontal style={styles.chipsBar} contentContainerStyle={styles.chips} showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                {chips.map((q) => (
                  <Pressable key={q.id} style={styles.chip} onPress={() => ask({ questionId: q.id, label: q.question })} accessibilityRole="button">
                    <Text style={styles.chipText}>{q.question}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            ) : null}

            <View style={styles.form}>
              <TextInput
                style={styles.input}
                value={text}
                onChangeText={setText}
                placeholder="Type your question…"
                placeholderTextColor="#9AA3B8"
                maxLength={500}
                returnKeyType="send"
                onSubmitEditing={submit}
                accessibilityLabel="Your question"
              />
              <Pressable
                style={[styles.send, (!text.trim() || busy) && styles.sendOff]}
                onPress={submit}
                disabled={!text.trim() || busy}
                accessibilityRole="button"
                accessibilityLabel="Send"
              >
                <Text style={styles.sendText}>Send</Text>
              </Pressable>
            </View>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  fab: {
    position: 'absolute', right: 16, bottom: 18, backgroundColor: colors.blue, borderRadius: 999,
    paddingHorizontal: 18, paddingVertical: 13, elevation: 6,
    shadowColor: '#000', shadowOpacity: 0.22, shadowRadius: 10, shadowOffset: { width: 0, height: 4 },
  },
  fabText: { color: '#fff', fontWeight: '800', fontSize: 15 },
  sheet: { flex: 1, backgroundColor: colors.blue },
  head: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingVertical: 14, backgroundColor: colors.blue },
  headTitle: { color: '#fff', fontWeight: '800', fontSize: 17 },
  headSub: { color: '#DCE6FF', fontSize: 12, marginTop: 2 },
  close: { color: '#fff', fontSize: 32, lineHeight: 32, paddingHorizontal: 4 },
  list: { flex: 1, backgroundColor: '#F7F9FD' },
  listContent: { padding: 14, gap: 10 },
  msg: { maxWidth: '86%', borderRadius: 14, paddingHorizontal: 13, paddingVertical: 10 },
  msgBot: { alignSelf: 'flex-start', backgroundColor: '#fff', borderWidth: 1, borderColor: colors.line, borderBottomLeftRadius: 4 },
  msgUser: { alignSelf: 'flex-end', backgroundColor: colors.blue, borderBottomRightRadius: 4 },
  msgBotText: { color: colors.ink, fontSize: 15, lineHeight: 21 },
  msgUserText: { color: '#fff', fontSize: 15, lineHeight: 21 },
  action: { color: colors.blue, fontWeight: '800', marginTop: 8, fontSize: 14 },
  chipsBar: { flexGrow: 0, backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: colors.line },
  chips: { paddingHorizontal: 12, paddingVertical: 10, gap: 8 },
  chip: { borderWidth: 1.5, borderColor: colors.line, borderRadius: 999, paddingHorizontal: 13, paddingVertical: 8, backgroundColor: '#fff' },
  chipText: { fontSize: 13, fontWeight: '600', color: colors.ink },
  form: { flexDirection: 'row', gap: 8, padding: 10, backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: colors.line },
  input: { flex: 1, borderWidth: 1.5, borderColor: colors.line, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: colors.ink },
  send: { backgroundColor: colors.blue, borderRadius: 12, paddingHorizontal: 16, justifyContent: 'center' },
  sendOff: { opacity: 0.45 },
  sendText: { color: '#fff', fontWeight: '800', fontSize: 15 },
});
