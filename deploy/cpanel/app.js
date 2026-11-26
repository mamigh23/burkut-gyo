process.umask(0o077)
process.env.NODE_ENV = 'production'

async function start() {
  const email = process.env.BURKUT_OWNER_EMAIL
  const name = process.env.BURKUT_OWNER_NAME
  const password = process.env.BURKUT_OWNER_PASSWORD
  delete process.env.BURKUT_OWNER_PASSWORD
  if (email || name || password) {
    const { createOwner } = await import('./server/owner.mjs')
    const { openDatabase } = await import('./server/store.mjs')
    const { db } = openDatabase()
    try {
      createOwner(db, { email, name, password, firstOnly: true })
    } finally {
      db.close()
    }
  }
  await import('./server/prod.mjs')
}

start().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
