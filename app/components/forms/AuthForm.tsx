import { StyledText, StyledTextInput, StyledView } from "@/components/StyledComponents";
import { validateEmail, validatePassword } from "@/utils/validation";
import { Controller, UseFormReturn } from "react-hook-form";
import { Platform, Pressable, StyleSheet, useColorScheme } from "react-native";

export interface FormInputs {
  email: string;
  password: string;
}

const twStyles = {
  outerContainer: "w-full space-y-5",
  textInput: "dark:text-white w-full rounded-xl p-3 dark:text-white",
  submitButton: "w-full rounded-lg bg-blue-500",
  submitButtonText: "w-full text-center text-black text-lg p-3 font-bold",
};
const styles = StyleSheet.create({
  textInput: {
    borderWidth: 1,
    padding: 12,
    borderRadius: 12,
  },
  errorText: {
    color: "red",
    marginTop: 4,
  },
});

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

  const colorScheme = useColorScheme();

  if (Platform.OS === "web")
    return (
      <form onSubmit={handleSubmit(onSubmit)} className={twStyles.outerContainer}>
        <div>
          <input
            type="email"
            placeholder="Email"
            className={twStyles.textInput}
            style={{ backgroundColor: colorScheme === "dark" ? "#262626 " : "#FFFFFF" }}
            {...register("email", { required: true, validate: validateEmail })}
          />
          {errors.email && <StyledText style={styles.errorText}>{errors.email.message}</StyledText>}
        </div>
        <div>
          <input
            type="password"
            placeholder="Password"
            className={twStyles.textInput}
            style={{ backgroundColor: colorScheme === "dark" ? "#262626 " : "#FFFFFF" }}
            {...register("password", { required: true, validate: validatePassword })}
          />
          {errors.password && <StyledText style={styles.errorText}>{errors.password.message}</StyledText>}
        </div>
        <button className={twStyles.submitButton} type="submit" disabled={isSubmitting}>
          <p className={twStyles.submitButtonText}>{submitButtonText}</p>
        </button>
      </form>
    );

  return (
    <StyledView className={twStyles.outerContainer}>
      <StyledView>
        <Controller
          control={control}
          name="email"
          rules={{
            required: true,
            validate: validateEmail,
          }}
          render={({ field: { onChange, onBlur, value } }) => (
            <StyledTextInput
              className={twStyles.textInput}
              style={{ ...styles.textInput, borderColor: colorScheme === "dark" ? "white" : "black" }}
              placeholder="Email"
              inputMode="email"
              onBlur={onBlur}
              onChangeText={onChange}
              value={value}
            />
          )}
        />
        {errors.email && <StyledText style={styles.errorText}>{errors.email.message}</StyledText>}
      </StyledView>

      <StyledView>
        <Controller
          control={control}
          name="password"
          rules={{
            required: true,
            minLength: 8,
            validate: validatePassword,
          }}
          render={({ field: { onChange, onBlur, value } }) => (
            <StyledTextInput
              className={twStyles.textInput}
              style={{ ...styles.textInput, borderColor: colorScheme === "dark" ? "white" : "black" }}
              placeholder="Password"
              inputMode="text"
              secureTextEntry
              onBlur={onBlur}
              onChangeText={onChange}
              value={value}
            />
          )}
        />
        {errors.password && <StyledText style={styles.errorText}>{errors.password.message}</StyledText>}
      </StyledView>

      <StyledView className={`${twStyles.submitButton}`}>
        <Pressable
          className="hover:opacity-90 disabled:opacity-75"
          onPress={handleSubmit(onSubmit)}
          disabled={isSubmitting}
        >
          <StyledText className={twStyles.submitButtonText}>{submitButtonText}</StyledText>
        </Pressable>
      </StyledView>
    </StyledView>
  );
}
