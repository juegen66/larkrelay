import { SignIn } from "@clerk/nextjs";

export default function SignInPage() {
  return (
    <div className="flex min-h-full flex-1 items-center justify-center bg-zinc-50 px-4 py-16 dark:bg-black">
      <SignIn
        appearance={{
          variables: {
            colorPrimary: "#18181b",
            borderRadius: "0.75rem",
          },
        }}
      />
    </div>
  );
}
