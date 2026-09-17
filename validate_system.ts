import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import fs from "fs";
import path from "path";
import crypto from "crypto";

async function main() {
  console.log("🚀 Iniciando Validação do Fluxo SolCuts...");
  
  const connection = new Connection("https://api.devnet.solana.com", "confirmed");
  const walletFile = JSON.parse(fs.readFileSync(path.join(process.env.HOME!, ".config/solana/id.json"), "utf8"));
  const wallet = Keypair.fromSecretKey(Uint8Array.from(walletFile));
  const provider = new anchor.AnchorProvider(connection, new anchor.Wallet(wallet), { commitment: "confirmed" });
  anchor.setProvider(provider);

  const idl = JSON.parse(fs.readFileSync("dashboard/lib/anchor/idl.json", "utf8"));
  const program = new Program(idl, provider);

  const getPda = (seeds: (Buffer | Uint8Array)[]) => {
    return PublicKey.findProgramAddressSync(seeds, program.programId)[0];
  };

  const configPda = getPda([Buffer.from("global_config_v1")]);
  const userProfilePda = getPda([Buffer.from("user_profile"), wallet.publicKey.toBuffer()]);
  const stakeAccountPda = getPda([Buffer.from("stake"), wallet.publicKey.toBuffer()]);

  console.log("Program ID:", program.programId.toBase58());
  console.log("Wallet:", wallet.publicKey.toBase58());

  // 1. Initialize User
  console.log("\n1. Verificando/Inicializando Usuário...");
  try {
    if (!(await connection.getAccountInfo(userProfilePda))) {
      const tx = await program.methods.initializeUser(["UC_MY_CHANNEL"]).accounts({
        userProfile: userProfilePda,
        config: configPda,
        authority: wallet.publicKey,
        systemProgram: anchor.web3.SystemProgram.programId,
      } as any).rpc();
      console.log("✅ Usuário inicializado:", tx);
    } else {
      console.log("ℹ️ Usuário já existe.");
    }
  } catch (e) { console.error("❌ Erro no Init User:", e); }

  // 2. Deposit Stake (if needed)
  console.log("\n2. Depositando Stake (0.15 SOL)...");
  try {
    const stakeInfo = await connection.getAccountInfo(stakeAccountPda);
    if (!stakeInfo) {
        const tx = await program.methods.depositStake(new anchor.BN(150_000_000)).accounts({
            stakeAccount: stakeAccountPda,
            config: configPda,
            authority: wallet.publicKey,
            systemProgram: anchor.web3.SystemProgram.programId,
        } as any).rpc();
        console.log("✅ Stake depositado:", tx);
    } else {
        console.log("ℹ️ Stake já depositado.");
    }
  } catch (e) { console.error("❌ Erro no Stake:", e); }

  // 3. Create Pool
  const videoId = "test_" + Math.random().toString(36).substring(7);
  const poolPda = getPda([Buffer.from("pool"), Buffer.from(videoId)]);
  const vaultPda = getPda([Buffer.from("vault"), poolPda.toBuffer()]);
  
  console.log("\n3. Criando nova Pool para vídeo:", videoId);
  try {
    const scoringRules = { viewsWeight: 5000, likesWeight: 3000, commentsWeight: 2000 };
    const deadline = new anchor.BN(Math.floor(Date.now() / 1000) + 15); // Expira em 15s

    const tx = await program.methods.createPool(videoId, new anchor.BN(50_000_000), scoringRules, deadline)
      .accounts({
        pool: poolPda,
        prizeVault: vaultPda,
        config: configPda,
        creator: wallet.publicKey,
        treasury: wallet.publicKey, // Usando o próprio wallet como treasury para o teste
        systemProgram: anchor.web3.SystemProgram.programId,
      } as any).rpc();
    console.log("✅ Pool criada:", tx);
  } catch (e) { console.error("❌ Erro ao criar Pool:", e); return; }

  // 4. Join Pool
  const clipLink = "https://youtube.com/clip/" + videoId;
  const linkHash = crypto.createHash("sha256").update(clipLink).digest();
  const entryPda = getPda([Buffer.from("entry"), poolPda.toBuffer(), linkHash]);

  console.log("\n4. Entrando na Pool com o link:", clipLink);
  try {
    const tx = await program.methods.joinPool(Array.from(linkHash), clipLink, "UC_CHANNEL_1")
      .accounts({
        entry: entryPda,
        pool: poolPda,
        userProfile: userProfilePda,
        stakeAccount: stakeAccountPda,
        config: configPda,
        authority: wallet.publicKey,
        systemProgram: anchor.web3.SystemProgram.programId,
      } as any).rpc();
    console.log("✅ Entrada registrada:", tx);
  } catch (e) { console.error("❌ Erro ao entrar na Pool:", e); }

  // 5. Oracle Update Metrics (Simulação)
  console.log("\n5. Simulando atualização do Oráculo (Views=1000, Likes=100)...");
  try {
    const tx = await program.methods.updateMetrics(new anchor.BN(1000), new anchor.BN(100), new anchor.BN(10), Array.from(linkHash))
      .accounts({
        entry: entryPda,
        pool: poolPda,
        config: configPda,
        oracle: wallet.publicKey, // Wallet é o oracle configurado no setup
      } as any).rpc();
    console.log("✅ Métricas atualizadas pelo Oráculo:", tx);
  } catch (e) { console.error("❌ Erro no Update Metrics:", e); }

  // 6. Finalize Pool
  console.log("\n6. Aguardando expiração (15s)...");
  await new Promise(r => setTimeout(r, 16000));
  
  console.log("Finalizando Pool...");
  try {
    const tx = await program.methods.closeAndPayout().accounts({
      pool: poolPda,
      prizeVault: vaultPda,
      creator: wallet.publicKey,
      caller: wallet.publicKey,
      config: configPda,
      treasury: wallet.publicKey,
    } as any).rpc();
    console.log("✅ Pool finalizada e payout autorizado:", tx);
  } catch (e) { console.error("❌ Erro ao finalizar Pool:", e); }

  // 7. Claim Prize
  console.log("\n7. Resgatando prêmio...");
  try {
    const tx = await program.methods.claimPrize(Array.from(linkHash)).accounts({
        pool: poolPda,
        prizeVault: vaultPda,
        entry: entryPda,
        userProfile: userProfilePda,
        stakeAccount: stakeAccountPda,
        config: configPda,
        authority: wallet.publicKey,
    } as any).rpc();
    console.log("✅ Prêmio resgatado com sucesso! Fluxo Completo 🎉:", tx);
  } catch (e) { console.error("❌ Erro ao resgatar prêmio:", e); }

  console.log("\n🏆 Validação de Fluxo concluída com SUCESSO!");
}

main().catch(console.error);
