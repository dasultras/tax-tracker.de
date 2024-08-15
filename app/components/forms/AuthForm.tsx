import { StyledText, StyledTextInput, StyledView } from "@/components/StyledComponents";
import { validateEmail, validatePassword } from "@/utils/validation";
import { Controller, UseFormReturn } from "react-hook-form";
import { Platform, Pressable } from "react-native";

export interface FormInputs {
  email: string;
  password: string;
}

const styles = {
  textInput: "rounded-lg border p-4 dark:text-white dark:border-white w-full dark:bg-neutral-900",
  submitButton: "w-full rounded-lg bg-blue-500",
  submitButtonText: "w-full text-center text-black text-lg p-3 font-bold",
};

export default function AuthForm({
  form,
  onSubmit,
  submitButtonText,
}: {
  form: UseFormReturn<FormInputs>;
  onSubmit: (data: FormInputs) => Promise<any>;
  submitButtonText: string;
}) {
  const {
    control,
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = form;

  if (Platform.OS === "web")
    return (
      <form onSubmit={handleSubmit(onSubmit)} className="w-full space-y-5">
        <div>
          <input
            type="email"
            placeholder="Email"
            className={styles.textInput}
            {...register("email", { required: true, validate: validateEmail })}
          />
          {errors.email && <StyledText className="mt-1 text-red-500">{errors.email.message}</StyledText>}
        </div>
        <div>
          <input
            type="password"
            placeholder="Password"
            className={styles.textInput}
            {...register("password", { required: true, validate: validatePassword })}
          />
          {errors.password && <StyledText className="mt-1 text-red-500">{errors.password.message}</StyledText>}
        </div>
        <button className={styles.submitButton} type="submit" disabled={isSubmitting}>
          <p className={styles.submitButtonText}>{submitButtonText}</p>
        </button>
      </form>
    );

  return (
    <>
      <Controller
        control={control}
        rules={{
          required: true,
          validate: validateEmail,
        }}
        render={({ field: { onChange, onBlur, value } }) => (
          <StyledView>
            <StyledTextInput
              className={styles.textInput}
              placeholder="Email"
              inputMode="email"
              onBlur={onBlur}
              onChangeText={onChange}
              value={value}
            />
            {errors.email && <StyledText className="mt-1 text-red-500">{errors.email.message}</StyledText>}
          </StyledView>
        )}
        name="email"
      />

      <Controller
        control={control}
        rules={{
          required: true,
          minLength: 8,
          validate: validatePassword,
        }}
        render={({ field: { onChange, onBlur, value } }) => (
          <StyledView>
            <StyledTextInput
              className={styles.textInput}
              placeholder="Password"
              inputMode="text"
              secureTextEntry
              onBlur={onBlur}
              onChangeText={onChange}
              value={value}
            />
            {errors.password && <StyledText className="mt-1 text-red-500">{errors.password.message}</StyledText>}
          </StyledView>
        )}
        name="password"
      />

      <StyledView className={`${styles.submitButton}`}>
        <Pressable
          className="hover:opacity-90 disabled:opacity-75"
          onPress={handleSubmit(onSubmit)}
          disabled={isSubmitting}
        >
          <StyledText className={styles.submitButtonText}>{submitButtonText}</StyledText>
        </Pressable>
      </StyledView>
    </>
  );
}
