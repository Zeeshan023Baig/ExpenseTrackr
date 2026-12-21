import { Sequelize, DataTypes } from "sequelize";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.join(__dirname, "..", ".env") });

const sequelize = process.env.DATABASE_URL
    ? new Sequelize(process.env.DATABASE_URL, {
        dialect: "mysql",
        dialectOptions: {
            ssl: {
                require: true,
                rejectUnauthorized: false,
            },
        },
        logging: false,
    })
    : new Sequelize(
        process.env.DB_NAME,
        process.env.DB_USER,
        process.env.DB_PASSWORD,
        {
            host: process.env.DB_HOST,
            dialect: "mysql",
            logging: false,
        }
    );

const connectDB = async () => {
    try {
        await sequelize.authenticate();
        console.log("MySQL Connected...");

        await sequelize.sync(); // Schema verified
        console.log("Database Synced...");

        const userTable = sequelize.models.User.getTableName();
        const queryInterface = sequelize.getQueryInterface();
        const columns = await queryInterface.describeTable(userTable);
        if (!Object.keys(columns).some(name => name.toLowerCase() === "webhooktoken")) {
            await queryInterface.addColumn(userTable, "webhookToken", {
                type: DataTypes.STRING,
                allowNull: true,
            });
            console.log("Added webhookToken to Users table.");
        }
        if (!Object.keys(columns).some(name => name.toLowerCase() === "resetpasswordtoken")) {
            await queryInterface.addColumn(userTable, "resetPasswordToken", {
                type: DataTypes.STRING(64),
                allowNull: true,
            });
        }
        if (!Object.keys(columns).some(name => name.toLowerCase() === "resetpasswordexpires")) {
            await queryInterface.addColumn(userTable, "resetPasswordExpires", {
                type: DataTypes.DATE,
                allowNull: true,
            });
        }
        const indexes = await queryInterface.showIndex(userTable);
        const isFullUniqueIndex = (index, field) => index.unique && !index.primary &&
            index.fields.length === 1 && index.fields[0].attribute.toLowerCase() === field.toLowerCase() &&
            !index.fields[0].length;
        if (!indexes.some(index => isFullUniqueIndex(index, "webhookToken"))) {
            // Earlier alter:true runs may have created redundant unique indexes.
            if (indexes.length >= 64) {
                for (const field of ["username", "email"]) {
                    const duplicates = indexes.filter(index => isFullUniqueIndex(index, field));
                    if (duplicates.length > 1) {
                        await queryInterface.removeIndex(userTable, duplicates[duplicates.length - 1].name);
                        break;
                    }
                }
            }
            await queryInterface.addIndex(userTable, ["webhookToken"], {
                unique: true,
                name: "users_webhook_token_unique",
            });
            console.log("Added unique webhookToken index.");
        }
        await sequelize.models.User.findOne({ attributes: ["webhookToken"], raw: true });
    } catch (error) {
        console.error("Error connecting to MySQL:", error.message);
        process.exit(1);
    }
};


export { sequelize, connectDB };
