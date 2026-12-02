import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';
import { authApi } from '@/api';
import { errorMessage } from '@/api/messages';
import { Alert, Button, Sheet, Text, TextField } from '@/components';
import { useSession } from './session';
import { useReauth } from './reauth';

/** Mounted once for signed-in staff: confirms it's still them before a privileged action. */
export function ReauthSheet() {
  const open = useReauth((s) => s.open);
  const finish = useReauth((s) => s.finish);
  const role = useSession((s) => s.session?.account.role);
  const needsCode = role === 'owner' || role === 'dispatcher' || role === 'restaurant_owner';
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const confirm = useMutation({
    mutationFn: () =>
      authApi.reauth({ password, ...(needsCode && code ? { totpCode: code.trim() } : {}) }),
    onSuccess: () => {
      setPassword('');
      setCode('');
      finish(true);
    },
  });
  const cancel = () => {
    setPassword('');
    setCode('');
    confirm.reset();
    finish(false);
  };
  return (
    <Sheet visible={open} onClose={cancel}>
      <View style={{ gap: 4 }}>
        <Text variant="h2">Confirm It’s You</Text>
        <Text variant="muted">
          This changes money, logins or settings, so enter your password again.
        </Text>
      </View>
      <TextField
        label="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="current-password"
      />
      {needsCode ? (
        <TextField
          label="Authenticator code"
          value={code}
          onChangeText={setCode}
          keyboardType="number-pad"
          maxLength={6}
          autoComplete="one-time-code"
        />
      ) : null}
      {confirm.error ? <Alert tone="danger" message={errorMessage(confirm.error)} /> : null}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Button variant="secondary" label="Cancel" onPress={cancel} />
        </View>
        <View style={{ flex: 2 }}>
          <Button
            label="Confirm"
            disabled={!password || (needsCode && code.trim().length !== 6)}
            loading={confirm.isPending}
            onPress={() => confirm.mutate()}
          />
        </View>
      </View>
    </Sheet>
  );
}
